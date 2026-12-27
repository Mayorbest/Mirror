# Search, revealing content and post views

## Database update
In Neon, run `infra/neon-update-009.sql` once (Ctrl+A, Run), after 008. It should end with **9**.
Do the `dev` branch first, test locally, then `main` (make a backup branch of main first).

## Search (`/search`)
- Phone: the search icon at the top right. Desktop: **Search** in the sidebar.
- Tabs: **Top** (a few of everything), **Posts**, **People**, **Topics**, **Communities**, **Stores**.
- Communities: by name, handle or description. 18+ communities stay hidden from teens; private ones show with a lock and a Request button.
- Stores: open stores with at least one product, by name, handle or town (e.g. "Yaba").
- At least 2 letters. Starting with `#` searches topics and tagged posts only.
- Teens see the same posts in search as in Explore (community posts only), and nothing from 18+ communities.

## Revealing content tag
- The switch is on the post form: "Contains revealing content" (swimwear, lingerie, sheer outfits).
- Never blurred. Who sees a tagged post:
  - Adults: shown, unless they turn it off in Settings → Revealing posts.
  - 16–17: hidden, unless they turn it on in Settings.
  - Under 16 and signed-out visitors: never shown.
  - The author always sees their own.
- The author or a community moderator / admin can add or remove the tag from the post's ⋯ menu.
  When a moderator adds it, the author gets an Activity message. Strikes for repeatedly leaving it off are given by hand, as now.

## Post views
- A view counts when at least half the post has been on screen for 1 second.
- One view per signed-in person per post. The author's own views and signed-out visitors don't count.
- Only the author sees the number (eye icon on their own posts).
- Views are sent in batches (at most one server call every 5 seconds) to keep within the hosting limits.

## Mixed feed (Home "All" and Explore)
Posts from the last 30 days are no longer just newest first. Each post gets a score:
- engagement = likes + 2 × comments + 3 × quotes + views ÷ 20
- score = (engagement + 2) ÷ (hours old + 2)^1.3, times a random factor between 0.6 and 1.4
- On Home, posts from people you follow and communities you joined get 1.5×.

So new posts get a head start, posts people engage with keep climbing, older ones slowly sink, and
every refresh shuffles things a little. The order stays the same while you press "Load more" (the
page remembers its shuffle). After the last 30 days run out, older posts follow, newest first.
Home "Following" stays newest first, so you never miss what people you follow just posted.
To tune it, change the numbers in `services/api/internal/social/ranked.go`.

## If search says "Couldn't search"
1. Look at the terminal running `pnpm api`. If it says **DATABASE IS OUT OF DATE**, run the
   `infra/neon-update-NNN.sql` file it names in Neon (on the same branch your `.env` points to).
2. If the page says the API doesn't know search yet, stop the API (Ctrl+C) and start it again.
3. A store only shows in search once it's open and has at least one product.
