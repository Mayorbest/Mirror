# Going live

The MVP has three parts to host: a PostgreSQL database, the Go API and the Next.js web app. Any provider works; this is one simple setup.

| Part | Suggested host | Notes |
| --- | --- | --- |
| Database | Neon, Supabase or Render Postgres | PostgreSQL 16. Needs the `citext` and `pgcrypto` extensions (all three providers allow them). |
| API | Render, Railway or Fly.io | Build `services/api`, start `./api`. Needs a disk (or S3) for images. |
| Web | Vercel | Root directory `apps/web`. |
| Domains | `mirror.app` (web) and `api.mirror.app` (API) | Use the same parent domain so sign-in cookies work. |

## 1. Database

Create the database, copy its connection string, then from your machine:

```bash
DATABASE_URL="postgres://…?sslmode=require" make migrate
```

## 2. API

Build command: `cd services/api && go build -o api ./cmd/api`
Start command: `cd services/api && ./api`

Environment variables:

| Variable | Value |
| --- | --- |
| `APP_ENV` | `production` |
| `DATABASE_URL` | from step 1 |
| `WEB_ORIGIN` | `https://mirror.app` |
| `API_PUBLIC_URL` | `https://api.mirror.app` |
| `JWT_SECRET` | output of `openssl rand -hex 32` (keep it secret; changing it signs everyone out) |
| `MEDIA_DIR` | a persistent disk path, e.g. `/data/media` |
| `SMTP_URL` | e.g. `smtp://user:pass@smtp.resend.com:587` (Resend, Postmark, Brevo, Mailgun…) |
| `EMAIL_FROM` | `Mirror <no-reply@mirror.app>` (the domain must be verified with your email provider) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | see below |

The API refuses to start in production with a weak `JWT_SECRET` or without https URLs.

**Images:** the MVP saves uploads to `MEDIA_DIR` on the API server. That's fine for one server with a persistent disk. Before running two or more API servers, move storage to S3, Cloudflare R2 or Cloudinary. Only `internal/media/media.go` needs to change.

## 3. Web

On Vercel: import the repo, set **Root Directory** to `apps/web`, and add:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://api.mirror.app` |

## 4. First admin

Sign up on the live site, then run once:

```bash
DATABASE_URL="…production…" make admin email=you@example.com
```

## Google sign-in

1. Google Cloud console → APIs & Services → Credentials → Create OAuth client ID → Web application.
2. Authorised redirect URI: `https://api.mirror.app/v1/auth/google/callback` (and `http://localhost:8080/v1/auth/google/callback` for development).
3. Put the client ID and secret in the API's environment.
4. Fill in the OAuth consent screen (app name, logo, privacy policy link) and publish it.

## Before launch checklist

- [ ] Privacy Policy, Terms and Community Guidelines pages written by the lawyer and linked in the footer
- [ ] Lawyer confirms the guardian-consent wording on `/guardian/[token]`
- [ ] Real SMTP set up, and the guardian email tested end to end
- [ ] `JWT_SECRET` set, https everywhere
- [ ] Daily database backups switched on
- [ ] At least one admin checking the report queue every day (target: within 24 hours)
- [ ] Image hash-matching for child-abuse material (e.g. Cloudflare CSAM Scanning Tool or Microsoft PhotoDNA) switched on before public launch
