# Verified ticks

| Tick | Who | Look |
|---|---|---|
| official | Mirror's own account (one only) | Round navy seal, gold rim, M |
| ceo | Founder & CEO (one only) | Faceted onyx, gold tick |
| team | Founding team | Faceted gold, navy tick |
| person | Verified people (later: premium) | Blue, white tick |
| store | Verified stores (later: CAC/papers + fee) | Green, white tick (on the store, not the person) |

## Database update
Run `infra/neon-update-010.sql` once in Neon (after 009). It should end with **10**.

## Giving a tick
**Admin tab → Verified**: type the username, pick the tick, press **Give tick**. Remove it from the list below.

Or in Neon's SQL Editor:
```sql
UPDATE profiles SET verified = 'official' WHERE username = 'mirror';
UPDATE profiles SET verified = 'ceo'      WHERE username = 'ceo_username';
UPDATE profiles SET verified = 'team'     WHERE username IN ('teammate1', 'teammate2');
UPDATE profiles SET verified = NULL       WHERE username = 'someone';   -- remove
```
Only one account can hold `official` and one `ceo`; move it by removing it from the old account first.

## Where it shows
Next to names on posts, quoted posts, comments, profiles, search results and "by @owner" on store pages.
Search lists Mirror, the CEO and the team first when they match.

## Later
- Verified stores: `stores.verified_at` is already in the database; the request flow (CAC or other papers, small fee) comes next.
- Verified people: the `person` tick exists; the request/premium flow comes later.
