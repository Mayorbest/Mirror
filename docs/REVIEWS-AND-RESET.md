# Forgot password, store mentions and reviews

Database: `infra/neon-update-012.sql` (after 011).

## Forgot password
- Sign in → **Forgot password?** → email → a one-time link, valid for an hour, at most 3 an hour.
- The page says the same thing whether or not the email has an account (so nobody can check who's on Mirror).
- Setting the new password signs the account out on every other device and signs this one in.
- Google sign-up accounts can use it to add a password.
- **Needs real email on the live site:** set `SMTP_URL` and `EMAIL_FROM` in Vercel (see DEPLOY.md). Without them the
  email is only printed in the API log, which is fine on your PC but means nobody receives it on the live site.

## Mentioning a store
- Type `@` and the store's link name, e.g. `@mayor-wears` (the part after `/s/` in the store link).
- It links to the store and tells the owner. If a person has the same username, the person wins.

## Product reviews
- 1–5 stars and up to 1,000 characters, one per person per product (they can edit or delete it).
- Store owners can't review their own products; they can reply once to each review (editable).
- "Verified buyer" shows when the reviewer received that product through a Mirror order.
- Products show ★ average (count) on cards and pages; stores show the average of all their reviews.
- Admins see **Remove** on any review. Rules are in the Community Guidelines (section 4).
- Products with reviews tell Google their rating, so results can show stars.
