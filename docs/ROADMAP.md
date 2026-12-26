# Mirror roadmap (agreed ideas, not built yet)

## Done
- Sizing (Fragrance, UK sizes, lengths in inches, ml, made to measure), December 2026
- Checkout in Flutterwave sandbox: delivery code, 48-hour window, disputes, seller payouts (ledger mode), December 2026
- Storefronts and product listings (web app, adults first), December 2026

## Next up
- Test checkout end to end in sandbox; lawyer check on holding payments; then live keys
- Shipping partner (ShipBubble or Sendbox): live delivery prices, booking and tracking at checkout
- Guardian approval for buyers and sellers aged 15–17 (needs real email)
- 3% fee for buyers paying from abroad (needs international cards switched on)
- Clear photos of deleted posts and listings after 30 days
- Play Store release once the MVP is complete (aimed at the 10,000-user push)

## Trust and status marks (future)

Three separate marks that must never look alike:

| Mark | Meaning | How you get it | Look |
|---|---|---|---|
| **Verified store** | Mirror checked who runs this store | Free. Passes Mirror's checks (ID, phone, bank account name matches, a few completed orders, no open disputes). Can be removed. | Navy tick |
| **Premium (Mirror Pro)** | Store pays for extra tools | Paid monthly subscription. Never implies trust. | Small "Pro" label |
| **Founding member** | Joined Mirror at the start | Admin only: Admin tab or Neon. Users can't pick it in Edit Profile. Permanent. | Unique gold mark, Fraunces style |

Build notes:
- Store a separate `founding_member boolean` (or `founding_at timestamp`) on profiles, plus `verified_at` / `pro_until` on stores. Don't add these to the user-pickable badges list.
- Admin tab: toggle Founding member and Verified, with an audit log of who changed it.
- Founding sellers already get 5% fees for 6 months; the founding mark pairs with that.

## Mirror Pro (suggestion, decide later)
- Introduce after stores have real sales (around the 3,000-user mark), not at launch.
- Perks: more product slots, store analytics, featured placement in Explore (labelled "Promoted"), custom store link, scheduled drops, priority support.
- Not for sale: the Verified tick, lower escrow protection for buyers, hiding reports.
- Free stores keep the core: listing, selling and escrow.
