// Package payments talks to Flutterwave (v3 API). The same code works with test keys
// (sandbox: no real money moves) and live keys; which one is used depends only on the
// FLW_SECRET_KEY in the environment.
package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Client struct {
	Base   string // https://api.flutterwave.com
	Secret string // FLWSECK_TEST-... (sandbox) or FLWSECK-... (live)
	HTTP   *http.Client
}

func New(base, secret string) *Client {
	if base == "" {
		base = "https://api.flutterwave.com"
	}
	return &Client{Base: strings.TrimRight(base, "/"), Secret: secret, HTTP: &http.Client{Timeout: 20 * time.Second}}
}

// Enabled is false when no secret key is set: checkout then says payments aren't set up.
func (c *Client) Enabled() bool { return c != nil && c.Secret != "" }

// TestMode is true with sandbox keys.
func (c *Client) TestMode() bool { return strings.Contains(c.Secret, "_TEST") }

// Error is a failure reported by Flutterwave, with their message.
type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string { return fmt.Sprintf("flutterwave %d: %s", e.Status, e.Message) }

func (c *Client) do(ctx context.Context, method, path string, body, out any) error {
	if !c.Enabled() {
		return errors.New("payments are not set up")
	}
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.Base+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.Secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := c.HTTP.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	var env struct {
		Status  string          `json:"status"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return &Error{Status: res.StatusCode, Message: "unreadable reply"}
	}
	if res.StatusCode >= 300 || env.Status != "success" {
		return &Error{Status: res.StatusCode, Message: env.Message}
	}
	if out != nil && len(env.Data) > 0 {
		return json.Unmarshal(env.Data, out)
	}
	return nil
}

// Naira turns kobo into the naira amount Flutterwave expects.
func Naira(kobo int64) float64 { return float64(kobo) / 100 }

// Kobo turns a naira amount from Flutterwave into kobo.
func Kobo(naira float64) int64 { return int64(naira*100 + 0.5) }

type Customer struct {
	Email string `json:"email"`
	Name  string `json:"name,omitempty"`
	Phone string `json:"phonenumber,omitempty"`
}

type PaymentRequest struct {
	TxRef       string
	AmountKobo  int64
	RedirectURL string
	Customer    Customer
	Title       string
	Description string
	Logo        string
}

// CreatePayment starts Flutterwave's hosted checkout and returns the link to send the buyer to.
func (c *Client) CreatePayment(ctx context.Context, p PaymentRequest) (string, error) {
	body := map[string]any{
		"tx_ref":       p.TxRef,
		"amount":       Naira(p.AmountKobo),
		"currency":     "NGN",
		"redirect_url": p.RedirectURL,
		"customer":     p.Customer,
		"customizations": map[string]string{
			"title": p.Title, "description": p.Description, "logo": p.Logo,
		},
		"configurations": map[string]any{"session_duration": 30},
	}
	var out struct {
		Link string `json:"link"`
	}
	if err := c.do(ctx, http.MethodPost, "/v3/payments", body, &out); err != nil {
		return "", err
	}
	if out.Link == "" {
		return "", errors.New("flutterwave returned no payment link")
	}
	return out.Link, nil
}

type Transaction struct {
	ID       int64   `json:"id"`
	TxRef    string  `json:"tx_ref"`
	Status   string  `json:"status"` // successful | failed | pending
	Amount   float64 `json:"amount"`
	Currency string  `json:"currency"`
	AppFee   float64 `json:"app_fee"`
}

// VerifyByRef looks a payment up by our reference. Always check a payment this way
// before treating an order as paid; never trust the redirect or webhook alone.
func (c *Client) VerifyByRef(ctx context.Context, txRef string) (*Transaction, error) {
	var t Transaction
	if err := c.do(ctx, http.MethodGet, "/v3/transactions/verify_by_reference?tx_ref="+url.QueryEscape(txRef), nil, &t); err != nil {
		return nil, err
	}
	return &t, nil
}

// Refund sends money back to the buyer's card or account.
func (c *Client) Refund(ctx context.Context, txID int64, amountKobo int64, note string) error {
	return c.do(ctx, http.MethodPost, fmt.Sprintf("/v3/transactions/%d/refund", txID),
		map[string]any{"amount": Naira(amountKobo), "comments": note}, nil)
}

type Bank struct {
	Code string `json:"code"`
	Name string `json:"name"`
}

func (c *Client) Banks(ctx context.Context) ([]Bank, error) {
	var banks []Bank
	err := c.do(ctx, http.MethodGet, "/v3/banks/NG", nil, &banks)
	return banks, err
}

// ResolveAccount returns the name on a Nigerian bank account.
func (c *Client) ResolveAccount(ctx context.Context, accountNumber, bankCode string) (string, error) {
	var out struct {
		AccountName string `json:"account_name"`
	}
	err := c.do(ctx, http.MethodPost, "/v3/accounts/resolve",
		map[string]string{"account_number": accountNumber, "account_bank": bankCode}, &out)
	return out.AccountName, err
}

type TransferRequest struct {
	BankCode      string
	AccountNumber string
	AmountKobo    int64
	Narration     string
	Reference     string
}

type Transfer struct {
	ID     int64  `json:"id"`
	Status string `json:"status"` // NEW | PENDING | SUCCESSFUL | FAILED
}

// Transfer pays a seller from Mirror's Flutterwave balance.
func (c *Client) Transfer(ctx context.Context, t TransferRequest) (*Transfer, error) {
	var out Transfer
	err := c.do(ctx, http.MethodPost, "/v3/transfers", map[string]any{
		"account_bank":   t.BankCode,
		"account_number": t.AccountNumber,
		"amount":         Naira(t.AmountKobo),
		"narration":      t.Narration,
		"currency":       "NGN",
		"debit_currency": "NGN",
		"reference":      t.Reference,
	}, &out)
	if err != nil {
		return nil, err
	}
	return &out, nil
}
