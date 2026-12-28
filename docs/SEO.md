# Google and link previews

## What's built
- `robots.txt`: Google may visit public pages; Admin, Settings, Checkout, Orders, your store tools, Search and sign-in pages stay out.
- `sitemap.xml`: rebuilt hourly from `/v1/sitemap`: stores, products, public communities, adult profiles, public posts, popular #topics.
- Every public page has its own title, description and share picture (Google, WhatsApp, X, Instagram links):
  posts, profiles, stores, products, communities, #topics. Default picture: `public/brand/og-image.png`.
- Products carry Google product data (price in ₦, in stock / sold out, the store) so they can show with a price in results.
- Stores are marked as clothing stores with their town; Mirror is marked as an organisation.
- Never on Google: revealing posts, private or 18+ communities, anything by under-18s, suspended or banned accounts.

## Setup after you buy the domain
1. Vercel → Settings → Environment Variables:
   - `NEXT_PUBLIC_SITE_URL` = `https://yourdomain` (no slash at the end)
2. Google Search Console → Add property:
   - **Domain** (best): add the TXT record it gives you to your DNS, then Verify. Or
   - **URL prefix** → HTML tag: copy only the `content="…"` code into `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` in Vercel, redeploy, then Verify.
3. Search Console → Sitemaps → add `sitemap.xml`.
4. Redeploy. Check `https://yourdomain/robots.txt` and `https://yourdomain/sitemap.xml` open.

## How to rank for fashion searches
Google rewards pages people find useful and other sites link to. The levers that matter most:
- Lots of good public posts with clear text and #topics (#asoebi, #models, #castingcall, #adire…).
- Stores with full product titles, descriptions and good photos.
- Links from blogs, press, Instagram bios and partner sites to Mirror pages.
- Speed and mobile quality (already good: fonts ship with the app, pages are light).
