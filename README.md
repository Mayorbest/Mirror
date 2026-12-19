# Mirror

Fashion, culture and lifestyle super app: community first, then storefronts and creative services with escrow.

This repo is the **January MVP**: sign-up with the age rules, profiles, follows, communities, posts with photos, comments, likes, feeds (with the age-based teen feed), notifications, report/block/strikes, and fashion and lifestyle ads managed from an admin page. Stores, checkout, escrow, delivery and gigs are Phase 2.

The product and architecture spec lives in the team doc (Mirror Project — Architecture & Business Spec v2).

## What's in this repo

```
mirror/
├── apps/web/              Next.js + TypeScript + Tailwind web app
├── services/api/          Go API
│   ├── cmd/api/           the HTTP server
│   ├── cmd/admin/         make someone an admin
│   ├── internal/          auth, social, moderation, ads, media, mail, httpx, config, database
│   └── migrations/        SQL migrations (golang-migrate)
├── packages/
│   ├── api-spec/          openapi.yaml: the contract between web and API
│   ├── api-client/        TypeScript client generated from the spec
│   └── design-tokens/     Figma colours and type as CSS variables
├── docs/                  ADS.md (running ads), DEPLOY.md (going live)
├── infra/                 docker-compose for local Postgres and Redis
└── .github/workflows/     CI
```

## First-time setup

You need: Go 1.24+, Node 22+, pnpm 10+, Docker and `make`. On Windows use Git Bash or WSL.

```bash
cp .env.example .env    # works as-is for local development
make setup              # Go modules (creates go.sum) + web packages
make up                 # Postgres and Redis in Docker
make migrate            # creates all tables and 7 starter communities
make dev                # API on :8080, web on :3000
```

Open http://localhost:3000 and sign up.

- **Emails in development** aren't sent. They print in the API's terminal, including the guardian approval link for teen sign-ups. Open that link in your browser to approve a teen account.
- **Become an admin:** sign up, then run `make admin email=you@example.com` and refresh. An **Admin** link appears in the sidebar for reports and ads.
- **Google sign-in** is optional. See "Google sign-in" in `docs/DEPLOY.md`. The button shows an error until it's set up.

After your first `make setup`, commit the new `services/api/go.sum`. CI needs it.

## Everyday commands

| Command | What it does |
| --- | --- |
| `make up` / `make down` | Start or stop Postgres and Redis |
| `make dev` | Run API and web together |
| `make migrate` / `make migrate-down` | Apply new migrations / undo the last one |
| `make migration name=add_stores` | Create a new empty migration pair |
| `make admin email=…` | Give admin rights (`role=user` to remove them) |
| `make generate` | Regenerate Go types and the TS client from `openapi.yaml` |
| `make test` | Go tests and web type-check |

## How the rules are built in

| Rule | Where |
| --- | --- |
| Under 13 refused, nothing stored | `services/api/internal/auth/handlers.go` (`createAccount`) and a database check |
| 13–17 need a guardian's approval before the account works | `auth/handlers.go` (guardian consent), web `/guardian/[token]` |
| Teens and signed-out visitors never see 18+ communities | `internal/social/posts.go` (`postQuery`) and `communities.go` |
| Teen Explore shows community posts only | `internal/social/feed.go` |
| Blocks hide people both ways | `postQuery` and `commentSelect` |
| 5 strikes in 12 months = ban; instant ban option | `internal/moderation/moderation.go` |
| No DMs | There is no messaging code. Order threads come with Phase 2 |
| One ad after every 6 posts; teens only get "everyone" ads | `internal/social/feed.go`, `internal/ads/ads.go` |

## How we work

- **The spec comes first.** Change `packages/api-spec/openapi.yaml`, run `make generate`, then write the Go handler and the page.
- **Every table change is a new migration.** Never edit a merged migration.
- **Money is stored as integers in minor units plus an ISO currency code.** Never floats. (Phase 2.)
- **Secrets never go in the repo.** `.env` is git-ignored; add new variable names to `.env.example`.
- One feature per branch, merged by pull request once CI is green.

## Build order

1. [x] Repo skeleton, health check
2. [x] Auth: email sign-up with date of birth, guardian approval, sign-in, sessions, Google
3. [x] Profiles, follows, blocks
4. [x] Communities (with age range), posts with photos, comments, likes
5. [x] Feeds (age-based for teens), notifications
6. [x] Reports, strikes, bans, admin queue
7. [x] Ads: admin page, feed placement, view and click counts
8. [ ] Before launch: Privacy Policy and Terms pages, real SMTP, image storage on S3/Cloudinary, deploy (see `docs/DEPLOY.md`)
9. [ ] Phase 2: stores, products, checkout (Flutterwave), escrow with 3-day release, delivery (Shipbubble), order threads, gigs
