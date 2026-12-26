# Going live on Vercel

Everything runs in one Vercel project: the Next.js site, the Go API, the database (Neon), and image storage (Vercel Blob). `vercel.json` at the repo root sends `/v1/*`, `/media/*` and `/health` to the Go API, and everything else to the site. Both share one address, so sign-in cookies just work and there is no CORS to set up.

## 1. Import the project

1. Vercel → Add New → Project → import `Mayorbest/Mirror`.
2. Leave **Root Directory** as `./` and **Application Preset** as **Services**. Don't click "Import single project".
3. Deploy. The first deploy may fail or show errors because the database isn't connected yet. That's expected.

## 2. Database (Neon)

1. In the project: **Storage → Create Database → Neon** → connect it to the project (all environments).
2. Vercel adds `DATABASE_URL` for you. It should be the **pooled** URL (the host contains `-pooler`).
3. From your laptop, create the tables (PowerShell, in the repo folder):

```powershell
make migrate DATABASE_URL="postgres://…neon…?sslmode=require"
```

Use the non-pooled URL (`DATABASE_URL_UNPOOLED` in Vercel's env list) for migrations if the pooled one complains.

No `make` on your PC? Use Neon's **SQL Editor** instead:

- New, empty database: paste `infra/neon-setup.sql` and click Run (it wipes the database first).
- Existing database: run each `infra/neon-update-00N.sql` you haven't run yet, in order, once each. `SELECT version FROM schema_migrations;` tells you the last one run (6 = stores, 7 = sizing, 8 = checkout).

## 3. Images (Vercel Blob)

1. **Storage → Create → Blob** → connect it to the project. Vercel adds `BLOB_READ_WRITE_TOKEN`.
2. Open the Blob store and copy its URL (looks like `https://abc123.public.blob.vercel-storage.com`).
3. Add the env var `MEDIA_URL_PREFIX` = that URL + `/media/`.

## 4. Environment variables

Settings → Environment Variables (Production):

| Variable | Value |
| --- | --- |
| `APP_ENV` | `production` |
| `WEB_ORIGIN` | your site URL, e.g. `https://mirror-xyz.vercel.app` (later your own domain) |
| `API_PUBLIC_URL` | the same URL as `WEB_ORIGIN` |
| `JWT_SECRET` | 64 random characters. PowerShell: `$b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b \| % { $_.ToString('x2') }) -join ''` |
| `MEDIA_URL_PREFIX` | from step 3 |
| `SMTP_URL`, `EMAIL_FROM` | when the email provider is ready (until then, emails print in the API logs) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional, see below |
| `NEXT_PUBLIC_CONTACT_EMAIL` | the email shown on the Privacy, Terms and Delete-account pages |
| `ANDROID_PACKAGE_NAME`, `ANDROID_CERT_SHA256` | once the Play Store app exists, see `docs/ANDROID.md` |
| `FLW_SECRET_KEY`, `FLW_WEBHOOK_HASH`, `PAYMENT_HOLD_MODE`, `CRON_SECRET` | checkout; leave `FLW_SECRET_KEY` empty to keep it off. See `docs/CHECKOUT.md` |

Leave `NEXT_PUBLIC_API_URL` **unset** on Vercel. Then **Deployments → ⋯ → Redeploy**.

Check `https://your-site/health`. It should say the database is ok.

> Sign-in only works on the address in `WEB_ORIGIN`. Preview links (the long ones per commit) will refuse logins. Test on the production address.

## 5. First admin

Sign up on the live site, then from your laptop:

```powershell
make admin email=you@example.com DATABASE_URL="postgres://…neon…"
```

## 6. Your own domain

Settings → Domains → add `yourdomain.com`, follow the DNS steps, then change `WEB_ORIGIN` and `API_PUBLIC_URL` to `https://yourdomain.com` and redeploy.

## Google sign-in

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorised redirect URI: `https://yourdomain.com/v1/auth/google/callback` (plus `http://localhost:8080/v1/auth/google/callback` for development).
3. Put the client ID and secret in Vercel's env vars and redeploy.
4. Fill in the OAuth consent screen (app name, logo, privacy policy link) and publish it.

## Limits to know

- Images are shrunk in the browser to max 2048px before upload. The server accepts up to 4 MB, which is Vercel's request size limit.
- The rate limiter counts per running copy of the API. Move it to Redis (Upstash, also in Vercel Storage) before the big launch.
- Hobby plan is for testing only. Upgrade to Pro before ads, sales or the public push.

## Before launch checklist

- [ ] Lawyer reviews the draft Privacy Policy, Terms and Community Guidelines (`/privacy`, `/terms`, `/guidelines`), then remove the "Draft" notice in `apps/web/app/(legal)/layout.tsx`
- [ ] Lawyer confirms the guardian-consent wording on `/guardian/[token]`
- [ ] Real SMTP set up, and the guardian email tested end to end
- [ ] `JWT_SECRET` set, https everywhere
- [ ] Neon backups/point-in-time restore checked
- [ ] At least one admin checking the report queue every day (target: within 24 hours)
- [ ] Image hash-matching for child-abuse material (e.g. Cloudflare CSAM Scanning Tool or Microsoft PhotoDNA) switched on before public launch
