package orders

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"mirror/api/internal/auth"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/payments"
)

// States are Nigeria's 36 states and the FCT, as shown at checkout.
var States = []string{"Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno",
	"Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT (Abuja)", "Gombe", "Imo", "Jigawa",
	"Kaduna", "Kano", "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo",
	"Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba", "Yobe", "Zamfara"}

func validState(s string) bool {
	for _, x := range States {
		if x == s {
			return true
		}
	}
	return false
}

type CreateInput struct {
	ProductID      string            `json:"productId"`
	OptionLabel    *string           `json:"optionLabel"`
	Quantity       int               `json:"quantity"`
	DeliveryMethod string            `json:"deliveryMethod"` // delivery | pickup
	Shipping       *Shipping         `json:"shipping"`
	Measurements   map[string]string `json:"measurements"`
	Note           *string           `json:"note"`
}

var phoneRe = regexp.MustCompile(`^\+?[0-9]{10,14}$`)

// listing is what checkout needs to know about the product and its store.
type listing struct {
	productID, storeID, sellerID, title, image, storeName string
	basePrice                                             int64
	madeToOrder                                           bool
	stock                                                 *int
	measurements                                          []string
	deliveryMode                                          string
	feeLagos, feeOther                                    int64
	pickup                                                bool
	feeBps                                                int
	foundingUntil                                         *time.Time
}

func (h *Handler) loadListing(ctx context.Context, v *auth.Viewer, productID string) (*listing, error) {
	var l listing
	err := h.DB.QueryRow(ctx, `
		SELECT p.id::text, s.id::text, s.owner_id::text, p.title, p.images[1], s.name, p.price_kobo, p.made_to_order,
		       p.stock, p.measurements, s.delivery_mode, s.fee_lagos_kobo, s.fee_other_kobo, s.pickup_available,
		       s.fee_bps, s.founding_until
		FROM products p
		JOIN stores s ON s.id = p.store_id
		JOIN users u  ON u.id = s.owner_id AND u.status = 'active'
		WHERE p.id = $1::uuid AND p.deleted_at IS NULL AND p.visible AND s.status = 'active'
		  AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $2::uuid AND b.blocked_id = s.owner_id)
		                                          OR (b.blocker_id = s.owner_id AND b.blocked_id = $2::uuid))`,
		productID, v.ID).Scan(&l.productID, &l.storeID, &l.sellerID, &l.title, &l.image, &l.storeName, &l.basePrice,
		&l.madeToOrder, &l.stock, &l.measurements, &l.deliveryMode, &l.feeLagos, &l.feeOther, &l.pickup,
		&l.feeBps, &l.foundingUntil)
	if database.IsNoRows(err) {
		return nil, nil
	}
	return &l, err
}

// rate is Mirror's cut for this store right now.
func (l *listing) rate(now time.Time) int {
	if l.foundingUntil != nil && now.Before(*l.foundingUntil) && l.feeBps > FoundingBps {
		return FoundingBps
	}
	return l.feeBps
}

// Quote is the money side of an order.
type Quote struct {
	Subtotal, Delivery, Total, Fee, Seller int64
	Bps                                    int
}

// price works out an order's money. Mirror's cut is on the item price, not delivery.
func price(unit int64, qty int, delivery int64, bps int) Quote {
	sub := unit * int64(qty)
	fee := (sub*int64(bps) + 5000) / 10000 // rounded to the nearest kobo
	return Quote{Subtotal: sub, Delivery: delivery, Total: sub + delivery, Fee: fee, Seller: sub - fee + delivery, Bps: bps}
}

func (h *Handler) createOrder(w http.ResponseWriter, r *http.Request) {
	var in CreateInput
	if !httpx.DecodeJSON(w, r, &in) {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	if !h.FLW.Enabled() {
		httpx.Error(w, http.StatusServiceUnavailable, "payments_off", "Checkout isn't switched on yet. Add the Flutterwave keys to turn it on.")
		return
	}
	if !v.IsAdult() {
		httpx.Error(w, http.StatusForbidden, "adults_only", "Buying is for adults for now. Buying with a parent or guardian is coming for ages 15 to 17.")
		return
	}
	if !uuidRe.MatchString(in.ProductID) {
		notFound(w)
		return
	}
	l, err := h.loadListing(ctx, v, in.ProductID)
	if err != nil {
		internalError(w)
		return
	}
	if l == nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "This product isn't available any more.")
		return
	}
	if l.sellerID == v.ID {
		httpx.Error(w, http.StatusBadRequest, "own_product", "You can't buy from your own store.")
		return
	}
	if in.Quantity < 1 || in.Quantity > 20 {
		httpx.Error(w, http.StatusBadRequest, "bad_quantity", "You can buy 1 to 20 at a time.")
		return
	}

	// Price and stock of the chosen size.
	unit, stock := l.basePrice, l.stock
	var optLabel *string
	var hasOptions bool
	if err := h.DB.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM product_options WHERE product_id = $1::uuid)`, l.productID).Scan(&hasOptions); err != nil {
		internalError(w)
		return
	}
	if hasOptions {
		if in.OptionLabel == nil || strings.TrimSpace(*in.OptionLabel) == "" {
			httpx.Error(w, http.StatusBadRequest, "pick_size", "Pick a size.")
			return
		}
		var label string
		var p *int64
		err := h.DB.QueryRow(ctx, `SELECT label, price_kobo, stock FROM product_options
			WHERE product_id = $1::uuid AND lower(label) = lower($2)`, l.productID, strings.TrimSpace(*in.OptionLabel)).Scan(&label, &p, &stock)
		if database.IsNoRows(err) {
			httpx.Error(w, http.StatusBadRequest, "pick_size", "That size isn't available any more.")
			return
		}
		if err != nil {
			internalError(w)
			return
		}
		if p != nil {
			unit = *p
		}
		optLabel = &label
	}
	if !l.madeToOrder && (stock == nil || *stock < in.Quantity) {
		left := 0
		if stock != nil {
			left = *stock
		}
		if left == 0 {
			httpx.Error(w, http.StatusConflict, "sold_out", "Sorry, this is sold out.")
		} else {
			httpx.Error(w, http.StatusConflict, "low_stock", fmt.Sprintf("Only %d left.", left))
		}
		return
	}

	// Measurements the seller asked for.
	meas := map[string]string{}
	if l.madeToOrder {
		for _, m := range l.measurements {
			val := strings.TrimSpace(in.Measurements[m])
			if val == "" {
				httpx.Error(w, http.StatusBadRequest, "measurements", "Fill in every measurement the seller needs.")
				return
			}
			if len([]rune(val)) > 20 {
				httpx.Error(w, http.StatusBadRequest, "measurements", "Each measurement is up to 20 characters, e.g. 36 in.")
				return
			}
			meas[m] = val
		}
	}
	measJSON, _ := json.Marshal(meas)

	var note *string
	if in.Note != nil {
		if t := strings.TrimSpace(*in.Note); t != "" {
			if len([]rune(t)) > 500 {
				httpx.Error(w, http.StatusBadRequest, "note", "The note to the seller is up to 500 characters.")
				return
			}
			note = &t
		}
	}

	// Delivery.
	var zone *string
	var ship Shipping
	var fee int64
	switch in.DeliveryMethod {
	case "pickup":
		if !l.pickup {
			httpx.Error(w, http.StatusBadRequest, "no_pickup", "This store doesn't offer pick-up.")
			return
		}
		if in.Shipping != nil { // name and phone help the seller recognise the buyer
			ship.Name, ship.Phone = strings.TrimSpace(in.Shipping.Name), strings.TrimSpace(in.Shipping.Phone)
		}
	case "delivery":
		if in.Shipping == nil {
			httpx.Error(w, http.StatusBadRequest, "address", "Add a delivery address.")
			return
		}
		ship = Shipping{
			Name: strings.TrimSpace(in.Shipping.Name), Phone: strings.ReplaceAll(strings.TrimSpace(in.Shipping.Phone), " ", ""),
			Address: strings.TrimSpace(in.Shipping.Address), City: strings.TrimSpace(in.Shipping.City), State: in.Shipping.State,
		}
		switch {
		case len([]rune(ship.Name)) < 2 || len([]rune(ship.Name)) > 60:
			httpx.Error(w, http.StatusBadRequest, "address", "Enter the name of the person receiving it.")
			return
		case !phoneRe.MatchString(ship.Phone):
			httpx.Error(w, http.StatusBadRequest, "address", "Enter a phone number the rider can call, e.g. 08012345678.")
			return
		case len([]rune(ship.Address)) < 5 || len([]rune(ship.Address)) > 200:
			httpx.Error(w, http.StatusBadRequest, "address", "Enter the full street address.")
			return
		case len([]rune(ship.City)) < 2 || len([]rune(ship.City)) > 60:
			httpx.Error(w, http.StatusBadRequest, "address", "Enter the town or area.")
			return
		case !validState(ship.State):
			httpx.Error(w, http.StatusBadRequest, "address", "Pick a state.")
			return
		}
		z := "other"
		if ship.State == "Lagos" {
			z = "lagos"
		}
		zone = &z
		if l.deliveryMode == "fee" {
			fee = l.feeOther
			if z == "lagos" {
				fee = l.feeLagos
			}
		}
	default:
		httpx.Error(w, http.StatusBadRequest, "delivery", "Choose delivery or pick-up.")
		return
	}

	q := price(unit, in.Quantity, fee, l.rate(time.Now()))
	nullIf := func(s string) *string {
		if s == "" {
			return nil
		}
		return &s
	}

	var id, code, ref string
	for attempt := 0; attempt < 3; attempt++ {
		code = randomCode()
		ref = txRef(code)
		err = h.DB.QueryRow(ctx, `
			INSERT INTO orders (code, buyer_id, store_id, seller_id, product_id, option_label, title, image,
			  unit_price_kobo, quantity, made_to_order, measurements, buyer_note, delivery_method, delivery_zone,
			  ship_name, ship_phone, ship_address, ship_city, ship_state, delivery_code, rider_token,
			  subtotal_kobo, delivery_fee_kobo, total_kobo, fee_bps, fee_kobo, seller_kobo, tx_ref)
			VALUES ($1, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
			  $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29) RETURNING id::text`,
			code, v.ID, l.storeID, l.sellerID, l.productID, optLabel, l.title, l.image, unit, in.Quantity,
			l.madeToOrder, measJSON, note, in.DeliveryMethod, zone, nullIf(ship.Name), nullIf(ship.Phone),
			nullIf(ship.Address), nullIf(ship.City), nullIf(ship.State), deliveryCode(), token(24),
			q.Subtotal, q.Delivery, q.Total, q.Bps, q.Fee, q.Seller, ref).Scan(&id)
		if database.UniqueViolation(err) == "" {
			break
		}
	}
	if err != nil {
		slog.Error("create order", "err", err)
		internalError(w)
		return
	}
	logEvent(ctx, h.DB, id, "created", v.ID, "")

	var email string
	_ = h.DB.QueryRow(ctx, `SELECT email FROM users WHERE id = $1::uuid`, v.ID).Scan(&email)
	link, err := h.FLW.CreatePayment(ctx, payments.PaymentRequest{
		TxRef: ref, AmountKobo: q.Total,
		RedirectURL: h.Cfg.WebOrigin + "/orders/" + id + "?paid=1",
		Customer:    payments.Customer{Email: email, Name: ship.Name, Phone: ship.Phone},
		Title:       "Mirror", Description: fmt.Sprintf("Order %s: %s", code, short(l.title, 60)),
		Logo: h.Cfg.WebOrigin + "/icons/icon-192.png",
	})
	if err != nil {
		slog.Error("flutterwave payment link", "err", err)
		httpx.Error(w, http.StatusBadGateway, "payment_start", "We couldn't open the payment page. Try again in a moment.")
		return
	}
	httpx.JSON(w, http.StatusCreated, map[string]string{"id": id, "code": code, "paymentLink": link})
}

// verifyOrder: the buyer is back from Flutterwave (or taps "I've paid"). Check with Flutterwave.
func (h *Handler) verifyOrder(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	v := auth.ViewerFrom(ctx)
	x, err := h.load(ctx, h.DB, id, false)
	if err != nil {
		internalError(w)
		return
	}
	if x == nil || !eq(x.buyerID, v.ID) {
		notFound(w)
		return
	}
	if x.Status == "pending_payment" {
		if err := h.confirmPayment(ctx, x.txRef); err != nil && !errors.Is(err, errNotPaid) {
			slog.Error("verify payment", "err", err, "order", x.Code)
		}
	}
	h.getOrder(w, r)
}

// webhook: Flutterwave tells us a payment happened. Checked against the secret hash,
// then confirmed again with Flutterwave before anything changes.
func (h *Handler) webhook(w http.ResponseWriter, r *http.Request) {
	want := h.Cfg.FLWWebhookHash
	got := r.Header.Get("verif-hash")
	if want == "" || subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	body, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	var ev struct {
		Event string `json:"event"`
		Data  struct {
			TxRef string `json:"tx_ref"`
		} `json:"data"`
	}
	_ = json.Unmarshal(body, &ev)
	w.WriteHeader(http.StatusOK)
	if ev.Event == "charge.completed" && ev.Data.TxRef != "" {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Second)
		defer cancel()
		if err := h.confirmPayment(ctx, ev.Data.TxRef); err != nil && !errors.Is(err, errNotPaid) {
			slog.Error("webhook payment", "err", err, "tx_ref", ev.Data.TxRef)
		}
	}
}

var errNotPaid = errors.New("not paid")

// confirmPayment marks an order paid once Flutterwave confirms the full amount, takes the
// item out of stock, and tells both sides. Safe to call more than once.
func (h *Handler) confirmPayment(ctx context.Context, ref string) error {
	t, err := h.FLW.VerifyByRef(ctx, ref)
	if err != nil {
		var fe *payments.Error
		if errors.As(err, &fe) && fe.Status < 500 {
			return errNotPaid // no such payment yet
		}
		return err
	}
	if t.Status != "successful" {
		return errNotPaid
	}
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var id string
	if err := tx.QueryRow(ctx, `SELECT id::text FROM orders WHERE tx_ref = $1`, ref).Scan(&id); err != nil {
		return err
	}
	x, err := h.load(ctx, tx, id, true)
	if err != nil || x == nil {
		return err
	}
	if x.Status != "pending_payment" && x.Status != "cancelled" {
		return nil // already handled
	}
	if t.TxRef != ref || t.Currency != "NGN" || payments.Kobo(t.Amount) < x.TotalKobo {
		logEvent(ctx, tx, id, "payment_mismatch", "", fmt.Sprintf("Flutterwave reported %s %.2f", t.Currency, t.Amount))
		_ = tx.Commit(ctx)
		return fmt.Errorf("payment for %s does not match the order", x.Code)
	}
	paidLate := x.Status == "cancelled" // the buyer cancelled, then paid anyway: refund

	inStock := true
	if !x.MadeToOrder && x.ProductID != nil && !paidLate {
		var tag interface{ RowsAffected() int64 }
		if x.OptionLabel != nil {
			tag, err = tx.Exec(ctx, `UPDATE product_options SET stock = stock - $3
				WHERE product_id = $1::uuid AND lower(label) = lower($2) AND stock >= $3`, *x.ProductID, *x.OptionLabel, x.Quantity)
			if err == nil && tag.RowsAffected() == 1 {
				_, err = tx.Exec(ctx, `UPDATE products SET stock = GREATEST(stock - $2, 0) WHERE id = $1::uuid`, *x.ProductID, x.Quantity)
			}
		} else {
			tag, err = tx.Exec(ctx, `UPDATE products SET stock = stock - $2 WHERE id = $1::uuid AND stock >= $2`, *x.ProductID, x.Quantity)
		}
		if err != nil {
			return err
		}
		inStock = tag.RowsAffected() == 1
	}

	gateway := payments.Kobo(t.AppFee)
	if paidLate || !inStock {
		if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'refunded', flw_tx_id = $2, gateway_fee_kobo = $3,
			paid_at = now(), refund_kobo = total_kobo, cancelled_at = COALESCE(cancelled_at, now()), updated_at = now()
			WHERE id = $1::uuid`, id, t.ID, gateway); err != nil {
			return err
		}
		why := "Sold out before payment came through."
		if paidLate {
			why = "Paid after the order was cancelled."
		}
		logEvent(ctx, tx, id, "refunded", "", why)
		if err := tx.Commit(ctx); err != nil {
			return err
		}
		h.refund(ctx, t.ID, x.TotalKobo, id, why)
		h.tell(ctx, x.buyerID, "order", id, fmt.Sprintf("Order %s: %s Your %s is being refunded.", x.Code, why, naira(x.TotalKobo)), "")
		return nil
	}

	if _, err := tx.Exec(ctx, `UPDATE orders SET status = 'paid', paid_at = now(), flw_tx_id = $2, gateway_fee_kobo = $3,
		updated_at = now() WHERE id = $1::uuid`, id, t.ID, gateway); err != nil {
		return err
	}
	logEvent(ctx, tx, id, "paid", "", naira(x.TotalKobo))
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	how := "Send it within the delivery time you promised, then add the tracking details."
	if x.DeliveryMethod == "pickup" {
		how = "The buyer will collect it. Enter their delivery code when you hand it over."
	}
	h.tell(ctx, x.sellerID, "sale", id, fmt.Sprintf("New order %s: %s × %d. %s", x.Code, short(x.Title, 40), x.Quantity, how),
		fmt.Sprintf("New order %s on Mirror", x.Code))
	h.tell(ctx, x.buyerID, "order", id, fmt.Sprintf("Payment received for %s. Mirror is holding it until you get your order. Your delivery code is on the order page.", x.Code),
		fmt.Sprintf("Order %s: payment received", x.Code))
	return nil
}

// tell puts a notice in someone's Activity and, when subject is set, emails them too.
func (h *Handler) tell(ctx context.Context, userID *string, kind, orderID, msg, subject string) {
	if userID == nil {
		return
	}
	if _, err := h.DB.Exec(ctx, `INSERT INTO notifications (user_id, kind, order_id, message)
		VALUES ($1::uuid, $2, $3::uuid, $4)`, *userID, kind, orderID, msg); err != nil {
		slog.Error("order notice", "err", err)
	}
	if subject == "" || h.Mail == nil {
		return
	}
	var email string
	if h.DB.QueryRow(ctx, `SELECT email FROM users WHERE id = $1::uuid`, *userID).Scan(&email) != nil {
		return
	}
	path := "/orders/" + orderID
	if kind == "sale" {
		path = "/store/orders/" + orderID
	}
	body := msg + "\n\nOpen the order: " + h.Cfg.WebOrigin + path + "\n\nMirror"
	if err := h.Mail.Send(ctx, email, subject, body); err != nil {
		slog.Error("order email", "err", err)
	}
}
