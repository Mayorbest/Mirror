# Running ads on Mirror

Ads are added and changed from the **Admin → Ads** page in the web app. No code changes or deploys are needed.

## Who can manage ads

Only admins. To make someone an admin, they sign up first, then a developer runs:

```bash
make admin email=their@email.com DATABASE_URL="postgres://...neon..."
```

Or, without a terminal, in Neon's SQL Editor:

```sql
UPDATE users SET role = 'admin' WHERE email = 'their@email.com';
```

They sign out and back in, and an **Admin** link appears in the sidebar.

## Add an ad

1. Go to **Admin → Ads → New ad**.
2. Fill in:
   - **Advertiser:** the business name, shown above the ad.
   - **Category:** fashion, beauty, hair, jewellery, footwear, photography, events, travel or lifestyle. Anything outside these isn't allowed.
   - **Headline** (up to 90 characters) and optional **text** (up to 200).
   - **Link:** where a tap goes. Must start with `https://`.
   - **Image:** click *Upload image*. Use a landscape photo, ideally 1200 × 628 px. Big photos are shrunk automatically before upload.
   - **Starts / Ends:** the ad only shows between these times.
   - **Audience:** *Everyone* (teens included) or *Adults only*. Choose adults only for anything not suitable for under-18s.
   - **Active:** untick to pause without deleting.
3. Click **Save ad**. It appears in feeds straight away if the dates have started.

## Change, pause or stop an ad

Click **Edit** next to it. Change anything and save. To stop it, untick **Active** or set the end date to now.

## Where ads appear

- One ad after every 6 posts in Home and Explore.
- When several ads are running, each slot picks one at random.
- Ads are labelled **Sponsored** and can't be targeted at individuals.
- Teen accounts and signed-out visitors only see ads set to *Everyone*.

## Reading the results

The table shows each ad's **views** (counted when half the ad is on screen), **clicks** and **CTR** (clicks ÷ views). Use these numbers when reporting to advertisers and pricing ad slots.

## Before accepting an ad

- It must fit the categories above. Gambling, loans, crypto, alcohol, politics and adult products are refused.
- Tour, travel and hotel advertisers must show their business registration first, because travel is a common scam category.
- The link must go to the advertiser's own site or an official booking page.

## Charging advertisers

Billing isn't built into the MVP. Agree the price and take payment outside the app (invoice or transfer), then create the ad. Self-serve ad buying with Flutterwave payments is planned for after Phase 2.
