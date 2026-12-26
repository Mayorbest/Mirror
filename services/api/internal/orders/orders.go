// Package orders is Mirror's checkout: buying a product, paying through Flutterwave,
// the delivery code, the 48-hour window, disputes and paying sellers.
//
// Where held money sits ("hold mode"):
//   - ledger (now): payments stay in Mirror's Flutterwave balance; this package records
//     what each seller is owed and pays them by Flutterwave transfer on release.
//   - escrow (later): Flutterwave holds the money. Not available on Starter accounts yet;
//     when it is, only Holder needs a second implementation.
package orders

import (
	"context"
	"crypto/rand"
	"encoding/base32"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"mirror/api/internal/auth"
	"mirror/api/internal/config"
	"mirror/api/internal/database"
	"mirror/api/internal/httpx"
	"mirror/api/internal/mail"
	"mirror/api/internal/payments"
)

// ReleaseAfter is how long the buyer has, after the delivery code is entered, to report a problem.
const ReleaseAfter = 48 * time.Hour

// FoundingBps is the founding sellers' rate (5%).
const FoundingBps = 500

type Handler struct {
	DB   *pgxpool.Pool
	Cfg  config.Config
	Mail mail.Mailer
	FLW  *payments.Client

	lastSweep atomic.Int64 // unix seconds of the last release sweep
}

func (h *Handler) Routes(mux *http.ServeMux) {
	req := auth.Require
	mux.HandleFunc("POST /v1/orders", req(h.createOrder))
	mux.HandleFunc("GET /v1/orders/{id}", req(h.getOrder))
	mux.HandleFunc("POST /v1/orders/{id}/verify", req(h.verifyOrder))
	mux.HandleFunc("POST /v1/orders/{id}/cancel", req(h.cancelOrder))
	mux.HandleFunc("POST /v1/orders/{id}/ship", req(h.shipOrder))
	mux.HandleFunc("POST /v1/orders/{id}/deliver", req(h.sellerDeliver))
	mux.HandleFunc("POST /v1/orders/{id}/confirm", req(h.confirmOrder))
	mux.HandleFunc("POST /v1/orders/{id}/dispute", req(h.disputeOrder))
	mux.HandleFunc("GET /v1/me/orders", req(h.myOrders))
	mux.HandleFunc("GET /v1/me/sales", req(h.mySales))

	mux.HandleFunc("GET /v1/rider/{token}", h.riderGet)
	mux.HandleFunc("POST /v1/rider/{token}", h.riderDeliver)

	mux.HandleFunc("GET /v1/banks", req(h.banks))
	mux.HandleFunc("PUT /v1/me/store/payout-account", req(h.setPayoutAccount))

	mux.HandleFunc("GET /v1/checkout/status", h.status)
	mux.HandleFunc("POST /v1/payments/flutterwave/webhook", h.webhook)
	mux.HandleFunc("GET /v1/cron/orders", h.cron) // Vercel Cron calls with GET
	mux.HandleFunc("POST /v1/cron/orders", h.cron)

	mux.HandleFunc("GET /v1/admin/orders", auth.RequireAdmin(h.adminOrders))
	mux.HandleFunc("POST /v1/admin/orders/{id}/resolve", auth.RequireAdmin(h.adminResolve))
	mux.HandleFunc("POST /v1/admin/stores/{slug}/founding", auth.RequireAdmin(h.adminFounding))
}

// ---------------------------------------------------------------- types

type Event struct {
	Kind      string    `json:"kind"`
	Note      *string   `json:"note"`
	CreatedAt time.Time `json:"createdAt"`
}

type Shipping struct {
	Name    string `json:"name"`
	Phone   string `json:"phone"`
	Address string `json:"address"`
	City    string `json:"city"`
	State   string `json:"state"`
}

type Order struct {
	ID              string            `json:"id"`
	Code            string            `json:"code"`
	Status          string            `json:"status"`
	Role            string            `json:"role"` // buyer | seller | admin: what the viewer is to this order
	ProductID       *string           `json:"productId"`
	Title           string            `json:"title"`
	Image           *string           `json:"image"`
	OptionLabel     *string           `json:"optionLabel"`
	UnitPriceKobo   int64             `json:"unitPriceKobo"`
	Quantity        int               `json:"quantity"`
	MadeToOrder     bool              `json:"madeToOrder"`
	Measurements    map[string]string `json:"measurements"`
	BuyerNote       *string           `json:"buyerNote"`
	DeliveryMethod  string            `json:"deliveryMethod"`
	DeliveryZone    *string           `json:"deliveryZone"`
	Shipping        *Shipping         `json:"shipping"`
	Courier         *string           `json:"courier"`
	TrackingNumber  *string           `json:"trackingNumber"`
	DeliveryCode    *string           `json:"deliveryCode"` // buyer only
	RiderLink       *string           `json:"riderLink"`    // seller only
	CodeAttempts    int               `json:"codeAttempts"`
	SubtotalKobo    int64             `json:"subtotalKobo"`
	DeliveryFeeKobo int64             `json:"deliveryFeeKobo"`
	TotalKobo       int64             `json:"totalKobo"`
	FeeKobo         *int64            `json:"feeKobo"`    // seller and admin
	SellerKobo      *int64            `json:"sellerKobo"` // seller and admin
	RefundKobo      int64             `json:"refundKobo"`
	PayoutStatus    *string           `json:"payoutStatus"` // seller and admin
	StoreSlug       *string           `json:"storeSlug"`
	StoreName       *string           `json:"storeName"`
	Buyer           *string           `json:"buyer"`  // username
	Seller          *string           `json:"seller"` // username
	PaidAt          *time.Time        `json:"paidAt"`
	ShippedAt       *time.Time        `json:"shippedAt"`
	DeliveredAt     *time.Time        `json:"deliveredAt"`
	ReleaseAt       *time.Time        `json:"releaseAt"`
	CompletedAt     *time.Time        `json:"completedAt"`
	DisputedAt      *time.Time        `json:"disputedAt"`
	DisputeReason   *string           `json:"disputeReason"`
	Resolution      *string           `json:"resolution"`
	CancelledAt     *time.Time        `json:"cancelledAt"`
	CreatedAt       time.Time         `json:"createdAt"`
	Events          []Event           `json:"events,omitempty"`
	// What the viewer can do now.
	CanCancel  bool `json:"canCancel"`
	CanShip    bool `json:"canShip"`
	CanDeliver bool `json:"canDeliver"`
	CanConfirm bool `json:"canConfirm"`
	CanDispute bool `json:"canDispute"`
	CanPay     bool `json:"canPay"`
}

// row holds everything read from the database before it is shaped for a viewer.
type row struct {
	Order
	buyerID, sellerID   *string
	code, riderToken    string
	feeKobo, sellerKobo int64
	payout              *string
	ship                Shipping
	txRef               string
	flwTxID             *int64
	deliveryDays        *int
}

const orderSelect = `
SELECT o.id::text, o.code, o.status, o.product_id::text, o.title, o.image, o.option_label, o.unit_price_kobo,
       o.quantity, o.made_to_order, o.measurements, o.buyer_note, o.delivery_method, o.delivery_zone,
       COALESCE(o.ship_name, ''), COALESCE(o.ship_phone, ''), COALESCE(o.ship_address, ''), COALESCE(o.ship_city, ''),
       COALESCE(o.ship_state, ''), o.courier, o.tracking_number, o.delivery_code, o.rider_token, o.code_attempts,
       o.subtotal_kobo, o.delivery_fee_kobo, o.total_kobo, o.fee_kobo, o.seller_kobo, o.refund_kobo,
       (SELECT p.status FROM payouts p WHERE p.order_id = o.id), s.slug::text, s.name,
       bp.username::text, sp.username::text, o.buyer_id::text, o.seller_id::text, o.tx_ref, o.flw_tx_id,
       (SELECT pr.delivery_days FROM products pr WHERE pr.id = o.product_id),
       o.paid_at, o.shipped_at, o.delivered_at, o.release_at, o.completed_at, o.disputed_at, o.dispute_reason,
       o.resolution, o.cancelled_at, o.created_at
FROM orders o
LEFT JOIN stores s    ON s.id = o.store_id
LEFT JOIN profiles bp ON bp.user_id = o.buyer_id
LEFT JOIN profiles sp ON sp.user_id = o.seller_id`

func scanRow(r interface{ Scan(...any) error }) (*row, error) {
	var x row
	var meas []byte
	err := r.Scan(&x.ID, &x.Code, &x.Status, &x.ProductID, &x.Title, &x.Image, &x.OptionLabel, &x.UnitPriceKobo,
		&x.Quantity, &x.MadeToOrder, &meas, &x.BuyerNote, &x.DeliveryMethod, &x.DeliveryZone,
		&x.ship.Name, &x.ship.Phone, &x.ship.Address, &x.ship.City, &x.ship.State, &x.Courier, &x.TrackingNumber,
		&x.code, &x.riderToken, &x.CodeAttempts, &x.SubtotalKobo, &x.DeliveryFeeKobo, &x.TotalKobo, &x.feeKobo,
		&x.sellerKobo, &x.RefundKobo, &x.payout, &x.StoreSlug, &x.StoreName, &x.Buyer, &x.Seller, &x.buyerID,
		&x.sellerID, &x.txRef, &x.flwTxID, &x.deliveryDays, &x.PaidAt, &x.ShippedAt, &x.DeliveredAt, &x.ReleaseAt,
		&x.CompletedAt, &x.DisputedAt, &x.DisputeReason, &x.Resolution, &x.CancelledAt, &x.CreatedAt)
	if err != nil {
		return nil, err
	}
	x.Measurements = map[string]string{}
	_ = json.Unmarshal(meas, &x.Measurements)
	return &x, nil
}

func (h *Handler) load(ctx context.Context, q database.Querier, id string, lock bool) (*row, error) {
	sql := orderSelect + ` WHERE o.id = $1::uuid`
	if lock {
		sql += ` FOR UPDATE OF o`
	}
	x, err := scanRow(q.QueryRow(ctx, sql, id))
	if database.IsNoRows(err) {
		return nil, nil
	}
	return x, err
}

func eq(p *string, s string) bool { return p != nil && *p == s }

// shape returns the order as the viewer may see it, or nil if they may not see it.
func (h *Handler) shape(x *row, v *auth.Viewer) *Order {
	o := x.Order
	switch {
	case eq(x.buyerID, v.ID):
		o.Role = "buyer"
	case eq(x.sellerID, v.ID):
		o.Role = "seller"
	case v.IsAdmin():
		o.Role = "admin"
	default:
		return nil
	}
	if o.Role == "seller" && o.Status == "pending_payment" {
		return nil // sellers only see paid orders
	}
	if o.DeliveryMethod == "delivery" {
		s := x.ship
		o.Shipping = &s
	}
	if o.Role == "buyer" && (o.Status == "paid" || o.Status == "shipped") {
		c := x.code
		o.DeliveryCode = &c
	}
	if o.Role != "buyer" {
		fee, sk := x.feeKobo, x.sellerKobo
		o.FeeKobo, o.SellerKobo, o.PayoutStatus = &fee, &sk, x.payout
	}
	if o.Role == "seller" && (o.Status == "paid" || o.Status == "shipped") {
		link := h.Cfg.WebOrigin + "/d/" + x.riderToken
		o.RiderLink = &link
	}
	now := time.Now()
	switch o.Role {
	case "buyer":
		o.CanPay = o.Status == "pending_payment"
		o.CanCancel = o.Status == "pending_payment"
		o.CanConfirm = o.Status == "delivered"
		o.CanDispute = canDispute(x, now)
	case "seller":
		o.CanCancel = o.Status == "paid"
		o.CanShip = o.Status == "paid" && o.DeliveryMethod == "delivery"
		o.CanDeliver = (o.Status == "paid" || o.Status == "shipped") && o.CodeAttempts < maxCodeAttempts
	}
	return &o
}

// canDispute: within the 48-hour window after delivery, or when a paid order is late.
func canDispute(x *row, now time.Time) bool {
	switch x.Status {
	case "delivered":
		return x.ReleaseAt != nil && now.Before(*x.ReleaseAt)
	case "shipped", "paid":
		days := 3
		if x.deliveryDays != nil {
			days = *x.deliveryDays
		}
		since := x.PaidAt
		if since == nil {
			return false
		}
		// Late: the promised delivery time plus 3 days has passed.
		return now.After(since.Add(time.Duration(days+3) * 24 * time.Hour))
	}
	return false
}

func (h *Handler) events(ctx context.Context, id string) []Event {
	rows, err := h.DB.Query(ctx, `SELECT kind, note, created_at FROM order_events WHERE order_id = $1::uuid ORDER BY id`, id)
	if err != nil {
		return nil
	}
	defer rows.Close()
	list := []Event{}
	for rows.Next() {
		var e Event
		if rows.Scan(&e.Kind, &e.Note, &e.CreatedAt) == nil {
			list = append(list, e)
		}
	}
	return list
}

func logEvent(ctx context.Context, q database.Execer, orderID, kind, actor, note string) {
	if _, err := q.Exec(ctx, `INSERT INTO order_events (order_id, kind, actor_id, note)
		VALUES ($1::uuid, $2, NULLIF($3, '')::uuid, NULLIF($4, ''))`, orderID, kind, actor, note); err != nil {
		slog.Error("order event", "err", err)
	}
}

// status tells the app whether checkout is on, and whether it's using test keys.
func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	on := h.FLW.Enabled()
	httpx.JSON(w, http.StatusOK, map[string]bool{"enabled": on, "testMode": on && h.FLW.TestMode()})
}

// ---------------------------------------------------------------- reading orders

func (h *Handler) getOrder(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	h.sweepSoon(ctx)
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	x, err := h.load(ctx, h.DB, id, false)
	if err != nil {
		internalError(w)
		return
	}
	var o *Order
	if x != nil {
		o = h.shape(x, auth.ViewerFrom(ctx))
	}
	if o == nil {
		notFound(w)
		return
	}
	o.Events = h.events(ctx, id)
	httpx.JSON(w, http.StatusOK, o)
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request, where string, args ...any) {
	ctx := r.Context()
	h.sweepSoon(ctx)
	v := auth.ViewerFrom(ctx)
	rows, err := h.DB.Query(ctx, orderSelect+where+` ORDER BY o.created_at DESC LIMIT 100`, args...)
	if err != nil {
		slog.Error("orders", "err", err)
		internalError(w)
		return
	}
	defer rows.Close()
	list := []Order{}
	for rows.Next() {
		x, err := scanRow(rows)
		if err != nil {
			internalError(w)
			return
		}
		if o := h.shape(x, v); o != nil {
			list = append(list, *o)
		}
	}
	httpx.JSON(w, http.StatusOK, list)
}

func (h *Handler) myOrders(w http.ResponseWriter, r *http.Request) {
	h.list(w, r, ` WHERE o.buyer_id = $1::uuid`, auth.ViewerFrom(r.Context()).ID)
}

// mySales: ?status=open (needs action) | done | all.
func (h *Handler) mySales(w http.ResponseWriter, r *http.Request) {
	filter := map[string]string{
		"":     ``,
		"all":  ``,
		"open": ` AND o.status IN ('paid', 'shipped', 'disputed')`,
		"done": ` AND o.status IN ('delivered', 'completed', 'refunded', 'cancelled')`,
	}[r.URL.Query().Get("status")]
	h.list(w, r, ` WHERE o.seller_id = $1::uuid AND o.status <> 'pending_payment'`+filter, auth.ViewerFrom(r.Context()).ID)
}

// ---------------------------------------------------------------- helpers

var uuidRe = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func pathID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !uuidRe.MatchString(id) {
		notFound(w)
		return "", false
	}
	return id, true
}

func internalError(w http.ResponseWriter) {
	httpx.Error(w, http.StatusInternalServerError, "internal", "Something went wrong.")
}

func notFound(w http.ResponseWriter) {
	httpx.Error(w, http.StatusNotFound, "not_found", "Order not found.")
}

func conflict(w http.ResponseWriter, msg string) {
	httpx.Error(w, http.StatusConflict, "wrong_state", msg)
}

// randomCode makes a short reference without look-alike characters.
func randomCode() string {
	const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
	b := make([]byte, 6)
	for i := range b {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		b[i] = alphabet[n.Int64()]
	}
	return "MR-" + string(b)
}

// deliveryCode is 6 random digits.
func deliveryCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(1_000_000))
	return fmt.Sprintf("%06d", n.Int64())
}

func token(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return strings.TrimRight(base64.RawURLEncoding.EncodeToString(b), "=")
}

func txRef(code string) string {
	b := make([]byte, 5)
	_, _ = rand.Read(b)
	return code + "-" + strings.ToLower(base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(b))
}

// naira formats kobo for messages: ₦41,500.
func naira(kobo int64) string {
	n := kobo / 100
	s := fmt.Sprintf("%d", n)
	var out []byte
	for i, c := range []byte(s) {
		if i > 0 && (len(s)-i)%3 == 0 {
			out = append(out, ',')
		}
		out = append(out, c)
	}
	return "₦" + string(out)
}

func short(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n]) + "…"
	}
	return s
}
