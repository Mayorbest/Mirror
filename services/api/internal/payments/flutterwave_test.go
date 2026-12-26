package payments

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func fake(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer FLWSECK_TEST-x" {
			w.WriteHeader(401)
			w.Write([]byte(`{"status":"error","message":"Invalid authorization key"}`))
			return
		}
		switch r.Method + " " + r.URL.Path {
		case "POST /v3/payments":
			var body map[string]any
			json.NewDecoder(r.Body).Decode(&body)
			if body["amount"].(float64) != 41500 || body["currency"] != "NGN" || body["tx_ref"] != "MR-ABC-1" {
				t.Errorf("payment body: %v", body)
			}
			w.Write([]byte(`{"status":"success","message":"Hosted Link","data":{"link":"https://checkout.flutterwave.com/v3/hosted/pay/abc"}}`))
		case "GET /v3/transactions/verify_by_reference":
			if r.URL.Query().Get("tx_ref") != "MR-ABC-1" {
				w.WriteHeader(404)
				w.Write([]byte(`{"status":"error","message":"No transaction was found"}`))
				return
			}
			w.Write([]byte(`{"status":"success","data":{"id":987,"tx_ref":"MR-ABC-1","status":"successful","amount":41500,"currency":"NGN","app_fee":581}}`))
		case "POST /v3/transfers":
			w.Write([]byte(`{"status":"success","data":{"id":55,"status":"NEW"}}`))
		default:
			w.WriteHeader(404)
			w.Write([]byte(`{"status":"error","message":"not found"}`))
		}
	}))
}

func TestClient(t *testing.T) {
	s := fake(t)
	defer s.Close()
	c := New(s.URL, "FLWSECK_TEST-x")
	ctx := context.Background()
	if !c.TestMode() {
		t.Error("test mode")
	}
	link, err := c.CreatePayment(ctx, PaymentRequest{TxRef: "MR-ABC-1", AmountKobo: 4_150_000, Customer: Customer{Email: "a@b.c"}})
	if err != nil || link == "" {
		t.Fatal(link, err)
	}
	tr, err := c.VerifyByRef(ctx, "MR-ABC-1")
	if err != nil || tr.ID != 987 || Kobo(tr.Amount) != 4_150_000 || Kobo(tr.AppFee) != 58_100 {
		t.Fatalf("%+v %v", tr, err)
	}
	if _, err := c.VerifyByRef(ctx, "nope"); err == nil {
		t.Fatal("missing payment should error")
	} else if fe, ok := err.(*Error); !ok || fe.Status != 404 {
		t.Fatalf("error type: %v", err)
	}
	if x, err := c.Transfer(ctx, TransferRequest{BankCode: "044", AccountNumber: "0690000040", AmountKobo: 100}); err != nil || x.ID != 55 {
		t.Fatal(x, err)
	}
	bad := New(s.URL, "wrong")
	if _, err := bad.CreatePayment(ctx, PaymentRequest{}); err == nil {
		t.Fatal("bad key accepted")
	}
	if (&Client{}).Enabled() {
		t.Fatal("no key should be disabled")
	}
}
