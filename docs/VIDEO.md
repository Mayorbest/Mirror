# Video posts (Cloudflare R2)

Videos: up to **60 seconds** and **50 MB** (MP4, MOV or WebM), one per post instead of photos.
They go from the phone straight to R2 with a one-time link, so Vercel never carries them.
A cover still is taken automatically. Nothing downloads until someone taps play.

Database: `infra/neon-update-013.sql` (after 012). Until the five R2 settings are set, the Video button stays hidden.

## Setting up R2 (about 15 minutes, free)

1. **Account.** Go to dash.cloudflare.com and sign up (use Mirror's email). Open **R2 Object Storage** in the left menu.
   Cloudflare may ask you to add a card to turn R2 on. It doesn't charge within the free amounts
   (10 GB stored a month; watching videos is always free).
2. **Bucket.** **Create bucket** → name `mirror-media` → location **Automatic** → Create.
3. **Public link.** Open the bucket → **Settings** → **Public access** → **R2.dev subdomain** → **Allow**.
   Copy the **Public bucket URL** (looks like `https://pub-1234abcd.r2.dev`). That's `R2_PUBLIC_URL`.
   The r2.dev link is fine for testers. Once you have your domain, connect `media.yourdomain` under
   **Custom Domains** in the same place and use that instead (faster, and no rate limit).
4. **Let the app upload.** Same Settings page → **CORS policy** → **Add CORS policy** → paste, using your real addresses:
   ```json
   [
     {
       "AllowedOrigins": ["https://YOUR-APP.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["PUT", "GET", "HEAD"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   Add your domain to `AllowedOrigins` later too.
5. **Keys.** Back on the R2 overview page → **Manage API tokens** → **Create API token**:
   - Permissions: **Object Read & Write**
   - Specify bucket: **mirror-media** only
   - Create → copy the **Access Key ID** and **Secret Access Key** (the secret is shown only once).
   - Your **Account ID** is on the R2 overview page (it's also in the S3 address `https://ACCOUNT_ID.r2.cloudflarestorage.com`).
6. **Mirror settings.** Put these in your root `.env` (for your PC) **and** in Vercel → Settings → Environment Variables:
   ```
   R2_ACCOUNT_ID=…
   R2_ACCESS_KEY_ID=…
   R2_SECRET_ACCESS_KEY=…
   R2_BUCKET=mirror-media
   R2_PUBLIC_URL=https://pub-….r2.dev
   ```
7. Restart the API (`pnpm api`) / redeploy Vercel. The **Video** button appears next to Photos.

## Check it works
Post a short video from your phone. If it stops at "Uploading…", the CORS step (4) is usually the cause:
check your site's exact address is in `AllowedOrigins` (no slash at the end).

## Good to know
- Videos follow the same rules as photos: the revealing-content tag, reports and moderation.
- Removing a post doesn't delete its video file from R2 yet (same as photos today). That clean-up is on the list.
- 10 GB holds roughly 200–500 short clips. After that it's about $0.015 per GB a month.

## How videos play (and why not from r2.dev)

The shared `pub-….r2.dev` address doesn't load on some Nigerian networks (it times out), so by
default Mirror plays each video from a signed link on R2's main address
(`<account>.r2.cloudflarestorage.com`), the same address uploads go to. Links last 3 hours and
the app gets a fresh one each time it loads posts, so nothing needs doing.

Once you own a domain and connect `media.yourdomain` under Custom Domains, set
`R2_PUBLIC_URL=https://media.yourdomain` and `R2_PLAYBACK=public`. Videos then come from
Cloudflare's cache, which is faster for lots of viewers. Old posts keep working either way.
