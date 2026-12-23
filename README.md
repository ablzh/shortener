# Shortener

A fast, lightweight URL shortener with dynamic SVG QR codes, asynchronous click analytics, and real-time dashboard updates — built with **Rust ([Loco.rs](https://loco.rs) / Axum)**, **SQLite (Sea-ORM)**, and **React + TypeScript**, compiled into a single binary and deployed with **Kamal 2**.

## Features

- **Guest & authenticated shortening:** Create short links without an account from the landing page, or sign in for full management.
- **Link controls:** Custom slugs (with reserved-word protection), optional titles, click caps (`max_clicks`), expiration dates (`expires_at`), pause/resume toggles, and previews of active destinations (`/preview/:slug`) that do not increment the counter.
- **Dynamic SVG QR codes:** Generated on the fly at `/qr/{slug}` with `410 Gone` handling for expired, paused, or limit-reached links.
- **Click analytics.** Each link has a lifetime counter. Account links also have a 30-day UTC chart, estimated unique visitors, top referring hosts, device types and browser families.
- **Abuse reports and moderation.** Visitors can report links by email without signing in. An operator can block or restore a short code, including a guest code. See [Report a link](docs/legal/abuse.md) and [CLI tasks](#cli-tasks).
- **Real-time updates via SSE:** Authenticated Server-Sent Events stream (`/api/realtime/events`) pushes link creations, edits, deletions, and live click increments to the owner's dashboard without polling.
- **Authentication & email flows:** JWT auth, registration with 6-digit salted SHA-256 email OTP (15-minute expiry, 5-attempt limit, 60-second resend cooldown), and password reset via SMTP.
- **End-to-end type safety:** Rust DTOs and SSE event payloads export TypeScript definitions into `frontend/src/bindings/` via `ts-rs`.

## Architecture

### Production Request Flow

```text
Browser / Client
       │  HTTPS :443 / HTTP :80
       ▼
  kamal-proxy          (TLS via Let's Encrypt, unbuffered SSE)
       │  HTTP :5150 (private Docker network)
       ▼
  shortener-cli        (Single Rust binary: Loco.rs / Axum + Tokio)
   ├── SPA middleware   ──► serves built React assets from frontend/dist
   ├── /s/{slug}        ──► 302 redirect + enqueues ClickTracker background worker
   ├── /qr/{slug}       ──► on-the-fly SVG QR code
   ├── /api/links/*     ──► Sea-ORM ──► SQLite (WAL mode on persistent volume)
   ├── /api/auth/*      ──► JWT + salted OTP + SMTP mailer
   └── /api/realtime/*  ──► SSE stream ◄── RealtimeBus (tokio::sync::broadcast)
```

No Nginx or Node.js runtime is required in production: the Docker image ships only `debian:bookworm-slim`, the compiled `shortener-cli` binary, `config/`, and the prebuilt static `frontend/dist` bundle.

### Tech Stack

| Layer | Technology |
|---|---|
| **Backend framework** | Rust + Loco.rs 1.4 (Axum 0.8 + Tokio) |
| **ORM & Database** | Sea-ORM 2.0 + SQLite (WAL mode, `auto_migrate` on boot) |
| **Background jobs** | Loco `BackgroundWorker` (`BackgroundAsync` in-process; switchable to `BackgroundQueue` with SQLite/Postgres/Redis) |
| **Real-time** | Axum `Sse` + in-memory `tokio::sync::broadcast` bus in Loco `SharedStore` |
| **API contract** | `ts-rs` (Rust structs/enums → TypeScript bindings) |
| **QR codes** | `qrcode` crate (SVG renderer) |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, shadcn/ui (Radix), TanStack Query v5, React Router, `@microsoft/fetch-event-source` |
| **Deployment** | Multi-stage Docker (native cross-compilation + BuildKit cache) + Kamal 2 |

### Notable Design Details

- **Async analytics.** The [tracker](src/workers/click_tracker.rs) skips known bots and link previews. For account links it extracts the UTC day, device type, browser family and referring HTTP(S) hostname. The job receives no raw IP address, browser string, full referrer or exact time. Guest jobs receive only the link ID.
- **Visit storage.** A [transaction](src/models/clicks.rs) increments `links.clicks_count` and updates separate daily counters in `clicks` for account links. The worker then emits a live update to the owner. For a known IP, [link_visitors](src/models/link_visitors.rs) stores one salted digest per link and the latest day seen. Repeated visits refresh that day. The report counts distinct codes within its window. Shared IPs, address changes, missing IPs and proxy configuration affect accuracy.
- **User-scoped SSE (`src/realtime.rs`, `src/controllers/realtime.rs`):** Events are published into a shared `tokio::sync::broadcast` channel stored in Loco's `AppContext.shared_store` and filtered server-side by `user_id` before serialization. Slow subscribers that lag behind the ring buffer receive a `resync` event; the frontend (`frontend/src/realtime/RealtimeContext.tsx`) applies a 1–3s random jitter before refetching TanStack Query caches to avoid thundering herds.
- **Worker execution modes:** Production currently uses `workers.mode: BackgroundAsync` (in-process async tasks for minimal footprint). If durable retries or long-running jobs are needed later, switching `config/production.yaml` to `BackgroundQueue` persists jobs in SQLite, Postgres, or Redis without changing worker code.

## Project Layout

```text
.
├── config/                  # Loco env configs (development, test, production) + Kamal deploy.yml
├── docs/legal/              # Public policy and help pages
├── migration/               # Sea-ORM migrations for accounts, links, moderation and statistics
├── src/
│   ├── app.rs               # Loco Hooks: routes, SharedStore bus, workers, tasks, graceful shutdown
│   ├── controllers/         # HTTP handlers: auth, links, redirect (+ QR), realtime (SSE)
│   ├── dtos/                # Typed JSON request/response DTOs with #[derive(TS)]
│   ├── mailers/             # Welcome/OTP, password reset, and magic-link email templates
│   ├── models/              # Domain logic and generated _entities
│   ├── realtime.rs          # In-memory user-scoped pub/sub event bus
│   ├── tasks/               # CLI tasks for user accounts, moderation and analytics cleanup
│   └── workers/             # ClickTracker background worker
├── frontend/
│   └── src/
│       ├── api/             # Typed API client & React Query hooks
│       ├── auth/            # Login, OTP registration, password reset, JWT token storage
│       ├── bindings/        # Auto-generated TypeScript types from Rust (ts-rs)
│       ├── components/      # shadcn/ui primitives & app components
│       ├── pages/           # Home, Dashboard, LinkAnalytics, Preview
│       └── realtime/        # SSE provider, cache patching, expiration timers
├── tests/                   # Rust model, request, worker, task, and insta snapshot tests
└── Dockerfile               # Multi-stage Node + Rust native cross-compile build
```

## API Overview

| Endpoint | Auth | Description |
|---|---|---|
| `GET /s/{slug}` | Public | Redirect (`302 Found`) and enqueue async click tracking; returns `404` or `410 Gone` |
| `GET /qr/{slug}` | Public | Dynamic SVG QR code for an active link |
| `GET /_health` | Public | Loco healthcheck used by `kamal-proxy` |
| `POST /api/links` | Optional JWT | Create a guest link or an authenticated link with full options |
| `GET /api/links` | JWT | Paginated list of the user's links (`page`, `page_size`, `search`, `status`) |
| `GET / PATCH / DELETE /api/links/{id}` | JWT | Fetch, update, or delete an owned link |
| `GET /api/links/{id}/analytics` | JWT | Last-30-days click metrics and breakdowns for an owned link |
| `GET /api/links/{slug}/preview` | Public | Active destination and status, without recording a click |
| `GET /api/realtime/events` | JWT | Authenticated SSE stream (`link.created`, `link.updated`, `link.deleted`, `link.clicked`, `resync`) |
| `POST /api/auth/register` | Public | Register account and issue 6-digit email verification OTP |
| `POST /api/auth/verify` | Public | Verify 6-digit OTP and return JWT |
| `POST /api/auth/resend-verification-mail` | Public | Re-issue verification OTP (60s cooldown) |
| `POST /api/auth/login` | Public | Authenticate verified user and return JWT |
| `POST /api/auth/forgot` / `reset` | Public | Request password reset email / complete reset |
| `GET /api/auth/current` | JWT | Return current authenticated user |

For `POST /api/auth/register` and each guest `POST /api/links`, include `"accepted_terms_version": "2026-12-23"` after accepting the [Terms of Use](docs/legal/terms.md). Missing or outdated versions return `400`. Authenticated link creation needs no extra field. The server records the version and acceptance time on the account or uses the guest link’s creation time. Existing records are left unchanged.

When updating the terms, keep the effective date and `TERMS_VERSION` in [the API](src/controllers/mod.rs) and [the client](frontend/src/lib/legal.ts) in sync.

The redirect, QR and public preview API return `410` for paused, expired or exhausted links. Missing and operator-blocked codes return `404`. Neither case exposes the destination. The SPA route `/preview/{slug}` loads the preview API and displays a message if the link is unavailable.

## Local Development

### Prerequisites

- Rust toolchain (`rustup`, stable) & `cargo`
- Node.js 22+ & `npm`

### 1. Build the frontend once

Loco's SPA middleware expects `frontend/dist` to exist at startup (`must_exist: true` in `config/development.yaml`):

```sh
cd frontend
npm ci
npm run build
cd ..
```

Vite builds four public pages from `docs/legal/`. Keep this directory alongside `frontend/` when building. Rebuild the frontend after editing the documents.

| Page | Route |
| --- | --- |
| [Privacy Notice](docs/legal/privacy.md) | `/privacy` |
| [Terms of Use](docs/legal/terms.md) | `/terms` |
| [Report a link](docs/legal/abuse.md) | `/abuse` |
| [For younger visitors](docs/legal/young-visitors.md) | `/privacy/young-visitors` |

### 2. Start the backend

```sh
cargo loco start --scheduler
```

The server listens on `http://localhost:5150`, automatically creates `shortener_development.sqlite`, and runs pending migrations. For a pre-existing database, review [the upgrade notes](#upgrading-an-existing-database) before starting any command that runs migrations.

> **Development email & OTP:** `config/development.yaml` sets `mailer.stub: true`, so no local SMTP server is required. When registering locally, the 6-digit verification OTP is logged directly to the backend console (`issued email verification OTP (development)`).

### 3. Frontend hot reload (optional)

For active frontend work, run the Vite dev server alongside `cargo loco start --scheduler`:

```sh
cd frontend
npm run dev
```

Vite serves on `http://localhost:5173` and proxies `/api`, `/api/realtime` (unbuffered), `/s`, and `/qr` to `http://localhost:${PORT:-5150}`.

### CLI Tasks

Run these examples against a development database. Replace `sample-code` or `USER_PID` with a verified value.

```sh
cargo loco task
cargo loco task link:moderate slug:sample-code action:block
cargo loco task link:moderate slug:sample-code action:unblock
cargo loco task user:delete pid:USER_PID
cargo loco task analytics:prune
cargo loco scheduler --list
```

- **Block a reported code.** Use only the short code, without a URL, and avoid visiting the reported destination. For a deployed instance, [run the command in the current Kamal container](https://kamal-deploy.org/docs/commands/running-commands-on-servers/) with `kamal app exec --reuse '/usr/app/shortener-cli task link:moderate slug:sample-code action:block'`. Check the public preview API for `404`. Repeat for other reported codes. A block hides the link from the dashboard and prevents edits and reuse, even after link deletion. It does not scan destinations, block other codes for the same URL or preserve evidence. Use `action:unblock` after review. Existing pauses, expiry and limits still apply.
- **Delete an account.** Confirm the PID and check preservation requirements first. The interactive command permanently deletes the account, its links and their analytics together. The owner can also delete individual links, including blocked links by ID. Guest links and the block list are independent. Links detached by an older release cannot be identified by a null owner alone.
- **Prune analytics.** Docker runs `start --scheduler`. Run one scheduler per database. It invokes `analytics:prune` on startup and at midnight UTC. A plain `start` omits this job. The job keeps today and the previous 29 UTC dates, removing older counters and visitor codes whose last visit is outside that window. It leaves lifetime counts and click limits intact. Check scheduler logs and rerun the task after an outage. This schedule does not cover infrastructure logs, email, backups or accounts.

## Testing & Quality Checks

```sh
# Backend formatting, linting, and full test suite (models, requests, SSE, workers, tasks)
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test

# Frontend tests, typecheck and production build
cd frontend
npm test
npm run typecheck
npm run build
```

Running `cargo test` also triggers `ts-rs` export tests, keeping `frontend/src/bindings/` in sync with Rust DTOs.

## Production Deployment (Kamal 2)

The [Dockerfile](Dockerfile) and [Kamal configuration](config/deploy.yml) target a single Linux VPS.

- **Native cross-compilation in Docker:** The multi-stage `Dockerfile` runs Node and `rustc` natively on `$BUILDPLATFORM` (e.g., Apple Silicon `arm64`) using `gcc-x86-64-linux-gnu` / `gcc-aarch64-linux-gnu` and BuildKit cache mounts, avoiding QEMU segfaults and slow emulated Rust builds when targeting `amd64` servers.
- **Persistent SQLite storage:** Mounted at `/app/data/shortener.sqlite` via the `shortener_data:/app/data` Docker volume.
- **Unbuffered SSE:** `config/deploy.yml` sets `proxy.buffering.responses: false` so `kamal-proxy` streams SSE events immediately alongside automatic Let's Encrypt HTTPS.

### Upgrading an Existing Database

**The [analytics migration](migration/src/m20261223_005321_aggregate_click_analytics.rs) is irreversible and auto-migration is enabled by default.** Review retention requirements before running this build against existing data. The application has no automatic legal hold.

1. Rehearse on an isolated SQLite backup. For the actual cutover, stop old writers and take a consistent backup including committed WAL changes. Verify restoration and protect the backup with a defined retention period. Do not run the old and new schemas concurrently.
2. Keep the existing `APP_IP_SALT` for continuity. The migration converts recent account visits to separate daily counts and link-specific visitor codes. It drops the old event table, including guest events and older visits. All lifetime counters survive. A rollback to the old schema requires restoring the backup.
3. Verify counts, scheduler startup, recipient-side email behavior and blocked-link responses before restoring traffic. Check proxy and provider logging separately. The production app disables Loco's default HTTP request logger, which includes request URLs and browser identification strings.

### Required Configuration

`config/production.yaml` intentionally omits defaults for sensitive values and fails fast at boot if any required variable is missing.

1. Copy `.kamal/secrets.example` to `.kamal/secrets` (git-ignored) and configure the required secrets.
   - `JWT_SECRET` — random 32-byte hex secret (`openssl rand -hex 32`)
   - `APP_IP_SALT` — separate random 32-byte hex secret for IP & OTP hashing
   - `MAILER_USER` / `MAILER_PASSWORD` — SMTP credentials
   - `KAMAL_REGISTRY_PASSWORD` — container registry token (e.g., GHCR PAT)
2. Export `KAMAL_SERVER_IP`, `KAMAL_SSH_USER` and **`MAILER_HOST`** in the shell running Kamal. `MAILER_PORT` defaults to 587. Check the domain, registry, `APP_BASE_URL`, `APP_MAIL_FROM` and `MAILER_SECURE` in `config/deploy.yml`. Check the SMTP provider’s tracking and retention settings against the [Privacy Notice](docs/legal/privacy.md). The analytics cleanup does not cover email logs.
3. Run the appropriate command after the checks above.

```sh
kamal setup   # First-time deploy (configures Docker, kamal-proxy, SSL, and app)
kamal deploy  # Subsequent releases, subject to the upgrade notes above
```
