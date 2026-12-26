package orders

import (
	"context"
	"fmt"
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

// ---------------------------------------------------------------- admin

// adminOrders: ?status=disputed (default) | all, ?q= order code or username.
func (h *Handler) adminOrders(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	where := ` WHERE o.status = 'disputed'`
	if r.URL.Query().Get("status") == "all" {
		where = ` WHERE o.status <> 'pending_payment'`
	}
	if q != "" {
		h.list(w, r, where+` AND (o.code ILIKE $1 OR bp.username ILIKE $1 OR sp.username ILIKE $1)`, "%"+strings.ReplaceAll(q, "%", "")+"%")
		return
	}
	h.list(w, r, where)
}

// adminResolve settles a dispute: release to the seller, refund everything, or refund part.
func (h *Handler) adminResolve(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action     string `json:"action"` // release | refund | partial
		AmountKobo int64  `json:"amountKobo"`
		Note       string `json:"note"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	in.Note = strings.TrimSpace(in.Note)
	if l := len([]rune(in.Note)); l < 5 || l > 1000 {
		httpx.Error(w, http.StatusBadRequest, "note", "Write a short note explaining the decision. Both sides will see it.")
		return
	}
	var after func(ctx context.Context)
	h.withOrder(w, r, "", func(ctx context.Context, tx database.Tx, x *row, v *auth.Viewer) bool {
		if x.Status != "disputed" && x.Status != "delivered" && x.Status != "shipped" && x.Status != "paid" {
			conflict(w, "Only open orders can be resolved.")
			return false
		}
		switch in.Action {
		case "release":
			_, _ = tx.Exec(ctx, `UPDATE orders SET resolution = $2 WHERE id = $1::uuid`, x.ID, in.Note)
			if !h.complete(ctx, tx, x, v.ID, "Mirror support: "+in.Note) {
				internalError(w)
				return false
			}
			after = func(ctx context.Context) {
				h.payOut(ctx, x.ID)
				h.tell(ctx, x.buyerID, "order", x.ID, fmt.Sprintf("Mirror support closed order %s and paid the seller: %s", x.Code, in.Note), fmt.Sprintf("Order %s: decision", x.Code))
				h.tell(ctx, x.sellerID, "sale", x.ID, fmt.Sprintf("Mirror support released your money for order %s: %s", x.Code, in.Note), fmt.Sprintf("Order %s: decision", x.Code))
			}
		case "refund", "partial":
			amount := x.TotalKobo
			if in.Action == "partial" {
				if in.AmountKobo < 100 || in.AmountKobo >= x.TotalKobo {
					httpx.Error(w, http.StatusBadRequest, "amount", "A partial refund is more than ₦1 and less than the order total.")
					return false
				}
				amount = in.AmountKobo
			}
			if _, err := tx.Exec(ctx, `UPDATE orders SET refund_kobo = $2, resolution = $3, updated_at = now() WHERE id = $1::uuid`, x.ID, amount, in.Note); err != nil {
				internalError(w)
				return false
			}
			x.RefundKobo = amount
			if in.Action == "refund" {
				if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'refunded', completed_at = now() WHERE id = $1::uuid`, x.ID); err != nil {
					internalError(w)
					return false
				}
				logEvent(ctx, tx, x.ID, "refunded", v.ID, "Mirror support: "+in.Note)
			} else if !h.complete(ctx, tx, x, v.ID, fmt.Sprintf("Mirror support refunded %s: %s", naira(amount), in.Note)) {
				internalError(w)
				return false
			}
			after = func(ctx context.Context) {
				if x.flwTxID != nil {
					h.refund(ctx, *x.flwTxID, amount, x.ID, "Mirror dispute decision")
				}
				if in.Action == "partial" {
					h.payOut(ctx, x.ID)
				}
				h.tell(ctx, x.buyerID, "order", x.ID, fmt.Sprintf("Mirror support refunded %s for order %s: %s", naira(amount), x.Code, in.Note), fmt.Sprintf("Order %s: refund on the way", x.Code))
				h.tell(ctx, x.sellerID, "sale", x.ID, fmt.Sprintf("Mirror support refunded the buyer %s for order %s: %s", naira(amount), x.Code, in.Note), fmt.Sprintf("Order %s: decision", x.Code))
			}
		default:
			httpx.Error(w, http.StatusBadRequest, "action", "Choose release, refund or partial.")
			return false
		}
		return true
	})
	if after != nil {
		after(context.WithoutCancel(r.Context()))
	}
}

// adminFounding turns the founding seller rate (5% for 6 months) on or off for a store.
func (h *Handler) adminFounding(w http.ResponseWriter, r *http.Request) {
	var in struct {
		On bool `json:"on"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	var until *time.Time
	if in.On {
		t := time.Now().AddDate(0, 6, 0)
		until = &t
	}
	tag, err := h.DB.Exec(r.Context(), `UPDATE stores SET founding_until = $2, updated_at = now() WHERE slug = $1`,
		strings.ToLower(r.PathValue("slug")), until)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusNotFound, "not_found", "Store not found.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// ---------------------------------------------------------------- payout bank account

var banksCache struct {
	sync.Mutex
	at    time.Time
	banks []payments.Bank
}

func (h *Handler) banks(w http.ResponseWriter, r *http.Request) {
	if !h.FLW.Enabled() {
		httpx.Error(w, http.StatusServiceUnavailable, "payments_off", "Payments aren't switched on yet.")
		return
	}
	banksCache.Lock()
	defer banksCache.Unlock()
	if time.Since(banksCache.at) > 12*time.Hour || len(banksCache.banks) == 0 {
		b, err := h.FLW.Banks(r.Context())
		if err != nil {
			httpx.Error(w, http.StatusBadGateway, "banks", "We couldn't load the list of banks. Try again.")
			return
		}
		banksCache.banks, banksCache.at = b, time.Now()
	}
	httpx.JSON(w, http.StatusOK, banksCache.banks)
}

var acctRe = regexp.MustCompile(`^[0-9]{10}$`)

// setPayoutAccount checks the account with Flutterwave and saves it on the person's store.
func (h *Handler) setPayoutAccount(w http.ResponseWriter, r *http.Request) {
	var in struct {
		BankCode      string `json:"bankCode"`
		BankName      string `json:"bankName"`
		AccountNumber string `json:"accountNumber"`
	}
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if !h.FLW.Enabled() {
		httpx.Error(w, http.StatusServiceUnavailable, "payments_off", "Payments aren't switched on yet.")
		return
	}
	if !acctRe.MatchString(in.AccountNumber) || in.BankCode == "" || len(in.BankCode) > 20 {
		httpx.Error(w, http.StatusBadRequest, "account", "Pick your bank and enter your 10-digit account number.")
		return
	}
	name, err := h.FLW.ResolveAccount(ctx, in.AccountNumber, in.BankCode)
	if err != nil || name == "" {
		httpx.Error(w, http.StatusBadRequest, "account", "We couldn't find that account. Check the number and the bank.")
		return
	}
	tag, err := h.DB.Exec(ctx, `UPDATE stores SET payout_bank_code = $2, payout_bank_name = $3, payout_account_number = $4,
		payout_account_name = $5, updated_at = now() WHERE owner_id = $1::uuid`,
		v.ID, in.BankCode, short(strings.TrimSpace(in.BankName), 80), in.AccountNumber, name)
	if err != nil {
		internalError(w)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.Error(w, http.StatusNotFound, "no_store", "Open a store first.")
		return
	}
	h.sweepSoon(context.WithoutCancel(ctx)) // send anything that was waiting for this account
	httpx.JSON(w, http.StatusOK, map[string]string{"accountName": name})
}
