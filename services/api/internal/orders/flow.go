package orders

import (
	"context"
	"crypto/subtle"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/payments"
)

const maxCodeAttempts = 5

// withOrder loads an order inside a transaction, locked, and checks the viewer's role.
func (h *Handler) withOrder(w http.ResponseWriter, r *http.Request, role string, fn func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx)
	x, err := h.load(ctx, tx, id, true)
	if err != nil {
		internalError(w)
		return
	}
	if x == nil || (role == "buyer" && !eq(x.buyerID, v.ID)) || (role == "seller" && !eq(x.sellerID, v.ID)) {
		notFound(w)
		return
	}
	if !fn(ctx, tx, x, v) {
		return
	}
	if err := tx.Commit(ctx); err != nil {
		internalError(w)
		return
	}
	h.getOrder(w, r)
}

// cancelOrder: the buyer drops an unpaid order, or the seller cancels a paid one they can't
// fulfil (the buyer gets everything back).
func (h *Handler) cancelOrder(w http.ResponseWriter, r *http.Request) {
	var after func()
	h.withOrder(w, r, "", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		switch {
		case eq(x.buyerID, v.ID) && x.Status == "pending_payment":
			if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1::uuid`, x.ID); err != nil {
				internalError(w)
				return false
			}
			logEvent(ctx, tx, x.ID, "cancelled", v.ID, "Cancelled before paying.")
		case eq(x.sellerID, v.ID) && x.Status == "paid":
			if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'refunded', refund_kobo = total_kobo, cancelled_at = now(),
				updated_at = now() WHERE id = $1::uuid`, x.ID); err != nil {
				internalError(w)
				return false
			}
			restock(ctx, tx, x)
			logEvent(ctx, tx, x.ID, "refunded", v.ID, "The seller cancelled the order.")
			after = func() {
				if x.flwTxID != nil {
					h.refund(context.WithoutCancel(ctx), *x.flwTxID, x.TotalKobo, x.ID, "Seller cancelled")
				}
				h.tell(ctx, x.buyerID, "order", x.ID, fmt.Sprintf("The seller cancelled order %s. Your %s is being refunded; it usually arrives within a few working days.", x.Code, naira(x.TotalKobo)),
					fmt.Sprintf("Order %s cancelled: refund on the way", x.Code))
			}
		default:
			conflict(w, "This order can't be cancelled now.")
			return false
		}
		return true
	})
	if after != nil {
		after()
	}
}

// restock puts cancelled items back.
func restock(ctx context.Context, tx database.Tx, x *row) {
	if x.MadeToOrder || x.ProductID == nil {
		return
	}
	if x.OptionLabel != nil {
		_, _ = tx.Exec(ctx, `UPDATE product_options SET stock = stock + $3 WHERE product_id = $1::uuid AND lower(label) = lower($2)`, *x.ProductID, *x.OptionLabel, x.Quantity)
	}
	_, _ = tx.Exec(ctx, `UPDATE products SET stock = stock + $2 WHERE id = $1::uuid AND stock IS NOT NULL`, *x.ProductID, x.Quantity)
}

// shipOrder: the seller has sent it. Courier name required; tracking number when there is one.
func (h *Handler) shipOrder(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Courier        string `json:"courier"`
		TrackingNumber string `json:"trackingNumber"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Courier, in.TrackingNumber = strings.TrimSpace(in.Courier), strings.TrimSpace(in.TrackingNumber)
	if l := len([]rune(in.Courier)); l < 2 || l > 60 {
		httpx.Error(w, http.StatusBadRequest, "courier", "Say who is delivering it, e.g. GIG Logistics or \"My own rider\".")
		return
	}
	if len([]rune(in.TrackingNumber)) > 80 {
		httpx.Error(w, http.StatusBadRequest, "tracking", "The tracking number is too long.")
		return
	}
	var tell func()
	h.withOrder(w, r, "seller", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		if x.Status != "paid" || x.DeliveryMethod != "delivery" {
			conflict(w, "Only paid orders for delivery can be marked as sent.")
			return false
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'shipped', courier = $2, tracking_number = NULLIF($3, ''),
			shipped_at = now(), updated_at = now() WHERE id = $1::uuid`, x.ID, in.Courier, in.TrackingNumber); err != nil {
			internalError(w)
			return false
		}
		note := in.Courier
		if in.TrackingNumber != "" {
			note += " · " + in.TrackingNumber
		}
		logEvent(ctx, tx, x.ID, "shipped", v.ID, note)
		tell = func() {
			h.tell(ctx, x.buyerID, "order", x.ID, fmt.Sprintf("Order %s is on its way (%s). Only give the rider your delivery code once the parcel is in your hands.", x.Code, note),
				fmt.Sprintf("Order %s is on its way", x.Code))
		}
		return true
	})
	if tell != nil {
		tell()
	}
}

// markDelivered checks the code and starts the 48-hour window. Called for the seller and the rider link.
// It returns a message for the person when the code is wrong or the order is in the wrong state.
func (h *Handler) markDelivered(ctx context.Context, tx database.Tx, x *row, code, actor string) (string, bool) {
	if x.Status != "paid" && x.Status != "shipped" {
		if x.Status == "delivered" || x.Status == "completed" {
			return "This order was already confirmed as delivered.", false
		}
		return "This order can't be marked as delivered.", false
	}
	if x.CodeAttempts >= maxCodeAttempts {
		return "Too many wrong codes. Contact Mirror support to unlock this order.", false
	}
	code = strings.TrimSpace(code)
	if subtle.ConstantTimeCompare([]byte(code), []byte(x.code)) != 1 {
		left := maxCodeAttempts - x.CodeAttempts - 1
		_, _ = tx.Exec(ctx, `UPDATE orders SET code_attempts = code_attempts + 1, updated_at = now() WHERE id = $1::uuid`, x.ID)
		logEvent(ctx, tx, x.ID, "wrong_code", actor, "")
		if left <= 0 {
			return "Wrong code. The order is now locked; contact Mirror support.", true
		}
		return fmt.Sprintf("Wrong code. %d tries left. Ask the buyer to read the code from their Mirror order page.", left), true
	}
	if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'delivered', delivered_at = now(), release_at = now() + $2::interval,
		updated_at = now() WHERE id = $1::uuid`, x.ID, fmt.Sprintf("%d hours", int(ReleaseAfter.Hours()))); err != nil {
		return "Something went wrong.", false
	}
	logEvent(ctx, tx, x.ID, "delivered", actor, "Delivery code confirmed.")
	return "", true
}

func (h *Handler) afterDelivered(ctx context.Context, x *row) {
	h.tell(ctx, x.buyerID, "order", x.ID, fmt.Sprintf("Order %s was delivered. Check it now: tap \"All good\" to pay the seller, or report a problem within 48 hours.", x.Code),
		fmt.Sprintf("Order %s delivered: check it within 48 hours", x.Code))
	h.tell(ctx, x.sellerID, "sale", x.ID, fmt.Sprintf("Order %s was delivered. You'll be paid when the buyer confirms, or automatically after 48 hours.", x.Code), "")
}

// sellerDeliver: the seller enters the buyer's code (pick-up, or their own rider).
func (h *Handler) sellerDeliver(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code string `json:"code"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	var done *row
	var failMsg string
	h.withOrder(w, r, "seller", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		msg, keep := h.markDelivered(ctx, tx, x, in.Code, v.ID)
		if msg != "" {
			if keep {
				_ = tx.Commit(ctx)
			}
			failMsg = msg
			httpx.Error(w, http.StatusBadRequest, "bad_code", msg)
			return false
		}
		done = x
		return true
	})
	if done != nil && failMsg == "" {
		h.afterDelivered(context.WithoutCancel(r.Context()), done)
	}
}

// ---------------------------------------------------------------- rider link (no account needed)

var tokenRe = regexp.MustCompile(`^[A-Za-z0-9_-]{20,64}$`)

type riderView struct {
	Code         string  `json:"code"`
	Title        string  `json:"title"`
	OptionLabel  *string `json:"optionLabel"`
	Quantity     int     `json:"quantity"`
	Status       string  `json:"status"`
	City         *string `json:"city"`
	StoreName    *string `json:"storeName"`
	AttemptsLeft int     `json:"attemptsLeft"`
}

func (h *Handler) riderLoad(ctx context.Context, q database.Querier, tok string, lock bool) (*row, error) {
	if !tokenRe.MatchString(tok) {
		return nil, nil
	}
	var id string
	err := q.QueryRow(ctx, `SELECT id::text FROM orders WHERE rider_token = $1`, tok).Scan(&id)
	if database.IsNoRows(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return h.load(ctx, q, id, lock)
}

func riderShape(x *row) riderView {
	rv := riderView{Code: x.Code, Title: x.Title, OptionLabel: x.OptionLabel, Quantity: x.Quantity, Status: x.Status,
		StoreName: x.StoreName, AttemptsLeft: max(0, maxCodeAttempts-x.CodeAttempts)}
	if x.ship.City != "" {
		c := x.ship.City + ", " + x.ship.State
		rv.City = &c
	}
	return rv
}

func (h *Handler) riderGet(w http.ResponseWriter, r *http.Request) {
	x, err := h.riderLoad(r.Context(), h.DB, r.PathValue("token"), false)
	if err != nil {
		internalError(w)
		return
	}
	if x == nil || x.Status == "pending_payment" {
		httpx.Error(w, http.StatusNotFound, "not_found", "This delivery link isn't valid.")
		return
	}
	httpx.JSON(w, http.StatusOK, riderShape(x))
}

// riderDeliver: the rider types the code the buyer reads out.
var riderLimit = struct {
	sync.Mutex
	hits map[string][]time.Time
}{hits: map[string][]time.Time{}}

func (h *Handler) riderDeliver(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Code string `json:"code"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	tok := r.PathValue("token")
	riderLimit.Lock()
	now := time.Now()
	recent := riderLimit.hits[tok][:0]
	for _, t := range riderLimit.hits[tok] {
		if now.Sub(t) < time.Minute {
			recent = append(recent, t)
		}
	}
	riderLimit.hits[tok] = append(recent, now)
	tooFast := len(recent) >= 5
	riderLimit.Unlock()
	if tooFast {
		httpx.Error(w, http.StatusTooManyRequests, "slow_down", "Wait a minute before trying again.")
		return
	}
	ctx := r.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		internalError(w)
		return
	}
	defer tx.Rollback(ctx)
	x, err := h.riderLoad(ctx, tx, tok, true)
	if err != nil {
		internalError(w)
		return
	}
	if x == nil || x.Status == "pending_payment" {
		httpx.Error(w, http.StatusNotFound, "not_found", "This delivery link isn't valid.")
		return
	}
	msg, keep := h.markDelivered(ctx, tx, x, in.Code, "")
	if msg != "" {
		if keep {
			_ = tx.Commit(ctx)
		}
		httpx.Error(w, http.StatusBadRequest, "bad_code", msg)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		internalError(w)
		return
	}
	h.afterDelivered(context.WithoutCancel(ctx), x)
	x.Status = "delivered"
	httpx.JSON(w, http.StatusOK, riderShape(x))
}

// ---------------------------------------------------------------- buyer: all good / problem

func (h *Handler) confirmOrder(w http.ResponseWriter, r *http.Request) {
	var released *row
	h.withOrder(w, r, "buyer", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		if x.Status != "delivered" {
			conflict(w, "You can confirm an order once it's delivered.")
			return false
		}
		if !h.complete(ctx, tx, x, v.ID, "The buyer confirmed all is good.") {
			internalError(w)
			return false
		}
		released = x
		return true
	})
	if released != nil {
		h.payOut(context.WithoutCancel(r.Context()), released.ID)
	}
}

func (h *Handler) disputeOrder(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Reason string `json:"reason"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if l := len([]rune(in.Reason)); l < 10 || l > 1000 {
		httpx.Error(w, http.StatusBadRequest, "reason", "Tell us what's wrong in a sentence or two (at least 10 characters).")
		return
	}
	var disputed *row
	h.withOrder(w, r, "buyer", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		if !canDispute(x, time.Now()) {
			conflict(w, "You can report a problem within 48 hours of delivery, or when an order is late.")
			return false
		}
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'disputed', disputed_at = now(), dispute_reason = $2,
			updated_at = now() WHERE id = $1::uuid`, x.ID, in.Reason); err != nil {
			internalError(w)
			return false
		}
		logEvent(ctx, tx, x.ID, "disputed", v.ID, in.Reason)
		disputed = x
		return true
	})
	if disputed != nil {
		ctx := context.WithoutCancel(r.Context())
		h.tell(ctx, disputed.sellerID, "sale", disputed.ID, fmt.Sprintf("The buyer reported a problem with order %s. The money is on hold while Mirror looks into it.", disputed.Code),
			fmt.Sprintf("Order %s: the buyer reported a problem", disputed.Code))
		h.tell(ctx, disputed.buyerID, "order", disputed.ID, fmt.Sprintf("We got your report on order %s. The money stays on hold, and Mirror support will reply within 2 working days.", disputed.Code), "")
	}
}

// ---------------------------------------------------------------- releasing money

// complete closes an order and records the seller's payout. The transfer happens after commit.
func (h *Handler) complete(ctx context.Context, tx database.Tx, x *row, actor, note string) bool {
	if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'completed', completed_at = now(), updated_at = now() WHERE id = $1::uuid`, x.ID); err != nil {
		return false
	}
	amount := max(0, x.sellerKobo-x.RefundKobo)
	if _, err := tx.Exec(ctx, `INSERT INTO payouts (order_id, store_id, amount_kobo, reference)
		SELECT o.id, o.store_id, $2, 'MRP-' || o.code FROM orders o WHERE o.id = $1::uuid
		ON CONFLICT (order_id) DO NOTHING`, x.ID, amount); err != nil {
		return false
	}
	logEvent(ctx, tx, x.ID, "completed", actor, note)
	return true
}

// payOut sends a seller their money (ledger mode). Payouts that can't go yet are retried by the sweep.
func (h *Handler) payOut(ctx context.Context, orderID string) {
	var p struct {
		id, ref, status, orderCode string
		amount                     int64
		bank, account, name        *string
		sellerID                   *string
	}
	err := h.DB.QueryRow(ctx, `
		SELECT p.id::text, p.reference, p.status, p.amount_kobo, o.code, s.payout_bank_code, s.payout_account_number,
		       s.payout_account_name, o.seller_id::text
		FROM payouts p JOIN orders o ON o.id = p.order_id LEFT JOIN stores s ON s.id = p.store_id
		WHERE p.order_id = $1::uuid`, orderID).Scan(&p.id, &p.ref, &p.status, &p.amount, &p.orderCode, &p.bank, &p.account, &p.name, &p.sellerID)
	if err != nil || p.status == "sent" {
		return
	}
	if p.amount == 0 {
		_, _ = h.DB.Exec(ctx, `UPDATE payouts SET status = 'sent', updated_at = now() WHERE id = $1::uuid`, p.id)
		return
	}
	if p.bank == nil || p.account == nil {
		if p.status != "awaiting_bank" {
			_, _ = h.DB.Exec(ctx, `UPDATE payouts SET status = 'awaiting_bank', updated_at = now() WHERE id = $1::uuid`, p.id)
			h.tell(ctx, p.sellerID, "sale", orderID, fmt.Sprintf("%s from order %s is ready for you. Add your bank account in Store settings to receive it.", naira(p.amount), p.orderCode),
				"Add your bank account to get paid on Mirror")
		}
		return
	}
	if !h.FLW.Enabled() {
		return
	}
	t, err := h.FLW.Transfer(ctx, payments.TransferRequest{
		BankCode: *p.bank, AccountNumber: *p.account, AmountKobo: p.amount,
		Narration: "Mirror order " + p.orderCode, Reference: p.ref,
	})
	if err != nil {
		slog.Error("payout", "err", err, "order", p.orderCode)
		_, _ = h.DB.Exec(ctx, `UPDATE payouts SET status = 'failed', error = $2, updated_at = now() WHERE id = $1::uuid`, p.id, short(err.Error(), 300))
		return
	}
	_, _ = h.DB.Exec(ctx, `UPDATE payouts SET status = 'sent', flw_transfer_id = $2, error = NULL, updated_at = now() WHERE id = $1::uuid`, p.id, t.ID)
	h.tell(ctx, p.sellerID, "sale", orderID, fmt.Sprintf("%s for order %s is on its way to your bank account.", naira(p.amount), p.orderCode),
		fmt.Sprintf("You've been paid for order %s", p.orderCode))
}

func (h *Handler) refund(ctx context.Context, flwTxID, amount int64, orderID, note string) {
	if amount <= 0 {
		return
	}
	if err := h.FLW.Refund(ctx, flwTxID, amount, note); err != nil {
		slog.Error("refund", "err", err, "order", orderID)
		logEvent(ctx, h.DB, orderID, "refund_failed", "", short(err.Error(), 200))
		return
	}
	logEvent(ctx, h.DB, orderID, "refund_sent", "", naira(amount))
}

// sweep releases money for orders whose 48 hours are up and retries payouts that didn't go.
func (h *Handler) sweep(ctx context.Context) (released int) {
	rows, err := h.DB.Query(ctx, `SELECT id::text FROM orders WHERE status = 'delivered' AND release_at <= now() LIMIT 200`)
	if err != nil {
		return 0
	}
	var due []string
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			due = append(due, id)
		}
	}
	rows.Close()
	for _, id := range due {
		tx, err := h.DB.Begin(ctx)
		if err != nil {
			return
		}
		x, err := h.load(ctx, tx, id, true)
		if err == nil && x != nil && x.Status == "delivered" && x.ReleaseAt != nil && !time.Now().Before(*x.ReleaseAt) &&
			h.complete(ctx, tx, x, "", "No problem reported within 48 hours.") && tx.Commit(ctx) == nil {
			released++
			h.payOut(ctx, id)
		}
		_ = tx.Rollback(ctx)
	}
	// Retry payouts that failed or were waiting for a bank account.
	rows, err = h.DB.Query(ctx, `SELECT p.order_id::text FROM payouts p LEFT JOIN stores s ON s.id = p.store_id
		WHERE p.status = 'failed' OR p.status = 'pending' OR (p.status = 'awaiting_bank' AND s.payout_account_number IS NOT NULL)
		ORDER BY p.created_at LIMIT 100`)
	if err != nil {
		return
	}
	var retry []string
	for rows.Next() {
		var id string
		if rows.Scan(&id) == nil {
			retry = append(retry, id)
		}
	}
	rows.Close()
	for _, id := range retry {
		h.payOut(ctx, id)
	}
	return released
}

// sweepSoon runs the sweep at most once a minute, in the background, when people look at orders.
// On Vercel there is no always-on process, so this plus the daily cron keeps money moving.
func (h *Handler) sweepSoon(ctx context.Context) {
	now := time.Now().Unix()
	last := h.lastSweep.Load()
	if now-last < 60 || !h.lastSweep.CompareAndSwap(last, now) {
		return
	}
	go func() {
		c, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Minute)
		defer cancel()
		h.sweep(c)
	}()
}

// RunSweeper releases money every few minutes when the API runs as a normal server (your PC).
func (h *Handler) RunSweeper(ctx context.Context) {
	t := time.NewTicker(2 * time.Minute)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			h.sweep(ctx)
		}
	}
}

// cron: Vercel calls this daily with the CRON_SECRET.
func (h *Handler) cron(w http.ResponseWriter, r *http.Request) {
	want := h.Cfg.CronSecret
	got := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	if want == "" || subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]int{"released": h.sweep(r.Context())})
}
