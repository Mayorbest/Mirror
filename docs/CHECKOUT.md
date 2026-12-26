# Checkout: how it works and how to test it

## How money moves

1. **Buyer pays** on Flutterwave's page: item + delivery, one payment. The money lands in
   Mirror's Flutterwave balance ("ledger" mode). Mirror's database records the order.
2. **Seller sends it** (their own rider or any courier) and adds the courier name and tracking number.
   For pick-up, the buyer collects it.
3. **Buyer gets a 6-digit delivery code.** They read it out **only once the parcel is in their hands**.
   The rider types it on the rider link (no app or account needed), or the seller types it on the order page.
4. **48 hours to check.** The buyer taps "Received, all good" (the seller is paid now) or "Report a problem"
   (money frozen; Mirror support decides in Admin → Orders). If they do nothing, the money is released after 48 hours.
5. **Seller is paid** by Flutterwave transfer to the bank account in Store settings, minus Mirror's fee
   (8%, or 5% for founding sellers) on the item price. Delivery fees go to the seller in full.
   Mirror pays Flutterwave's processing fee out of its cut.

Example: ₦42,000 perfume + ₦2,500 Lagos delivery, founding seller (5%):
buyer pays ₦44,500 · Mirror keeps ₦2,100 · seller receives ₦42,400.

Safety rules built in:
- Payments are always re-checked with Flutterwave before an order counts as paid (never trusted from the browser).
- Stock is taken when payment is confirmed. If it sold out in the meantime, the buyer is refunded automatically.
- The delivery code locks after 5 wrong tries; the seller never sees the code.
- Account deletion is blocked while someone has an order in progress.
- Buying is adults-only for now (guardian buying for 15–17 comes later).

## Test it on your PC (sandbox: no real money)

### 1. Get test keys
1. Log in to the Flutterwave dashboard and switch on **Test mode** (top of the dashboard).
2. **Settings → API keys**: copy the **Secret key** (starts with `FLWSECK_TEST-`).

### 2. Put them in `C:\Projects\Mirror\.env`
```
FLW_SECRET_KEY=FLWSECK_TEST-xxxxxxxxxxxxxxxxxxxxxxxx-X
FLW_WEBHOOK_HASH=any-long-random-text-123
PAYMENT_HOLD_MODE=ledger
CRON_SECRET=another-long-random-text-456
```
Never put the secret key in GitHub (`.env` is ignored by Git).

### 3. Update your test database
In Neon, with the **dev** branch selected, run `infra/neon-update-008.sql` (Ctrl+A, Run). It should end with **8**.

### 4. Restart
`pnpm api` and `pnpm dev` again. The API window should say **checkout on** with `flutterwave_test_mode=true`.

### 5. Walk through an order
You need two accounts: a **seller** (your main account with a store) and a **buyer**
(a second account, in a private/incognito window). Both must be 18+.

1. **Seller → Store settings**: set delivery fees (or free delivery, or pick-up), and under **Getting paid**
   add a bank account. In test mode, use one of Flutterwave's test accounts (e.g. Access Bank `0690000031`).
2. **Buyer**: open a product → pick a size → **Buy now** → fill the address → **Pay**.
3. On Flutterwave's test page pay by card:
   **5531 8866 5214 2950**, expiry **09/32**, CVV **564**, PIN **3310**, OTP **12345**.
4. You're sent back to the order page; it checks the payment and shows **your delivery code**.
5. **Seller → Store → Orders**: open the order → **Mark as sent** → then type the buyer's code
   (or **Copy rider link**, open it on your phone, and type the code there).
6. **Buyer**: the order now says **Delivered**. Tap **Received, all good** → the seller's payout is sent.
   Or tap **Report a problem** → then as admin, **Admin → Orders → Decide** (pay seller, refund, or refund part).
7. Check **Activity → Orders** on both accounts, and the emails printed in the API window.

Other things to try: cancel an unpaid order; seller cancels a paid order (full refund);
type a wrong code 5 times (order locks); buy the last item of a size and watch it show as sold out;
switch a store to free delivery or pick-up.

> On your PC, Flutterwave can't send webhooks to `localhost`, so the app checks the payment when the
> buyer returns (and the **Check again** button). On Vercel, add the webhook too (below).

## Going live later (after testing and the lawyer's go-ahead)

In Vercel → Settings → Environment Variables (Production), add `FLW_SECRET_KEY` (start with the
**test** key on the live site too, until you're ready), `FLW_WEBHOOK_HASH`, `PAYMENT_HOLD_MODE=ledger`,
`CRON_SECRET`. Then in Flutterwave → **Settings → Webhooks**: URL `https://YOUR-SITE/v1/payments/flutterwave/webhook`,
the same secret hash, and switch on retries. Vercel runs the daily release job by itself (`vercel.json` → crons).

For real money: switch the keys to live ones, set Flutterwave to keep funds in your Flutterwave balance
(payout balance) instead of sending them to your bank daily, and keep enough balance for refunds.
Ask your lawyer first whether Mirror holding buyers' payments needs a licence.

If Flutterwave later enables **escrow** for your account, only the "where money is held" part changes;
the rest of checkout stays the same.
