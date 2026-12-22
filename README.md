# Shortener

A fast, lightweight URL shortener with dynamic SVG QR codes, asynchronous privacy-first click analytics, and real-time dashboard updates — built with **Rust ([Loco.rs](https://loco.rs) / Axum)**, **SQLite (Sea-ORM)**, and **React + TypeScript**, compiled into a single binary and deployed with **Kamal 2**.

## Features

- **Guest & authenticated shortening:** Create short links anonymously from the landing page, or sign in for full management.
- **Link controls:** Custom slugs (with reserved-word protection), optional titles, click caps (`max_clicks`), expiration dates (`expires_at`), pause/resume toggles, and safe destination previews (`/preview/:slug`) that do not record clicks.
- **Dynamic SVG QR codes:** Generated on the fly at `/qr/{slug}` with `410 Gone` handling for expired, paused, or limit-reached links.
- **Async click analytics:** Redirects (`/s/{slug}`) return `302 Found` immediately while a background worker filters known bots/link-preview crawlers, hashes client IPs with a server-side salt (SHA-256) for privacy-friendly unique visitor counts, parses device/browser/referer metadata, and atomically records clicks.
- **30-day analytics dashboard:** Total clicks, unique visitors, dense daily click chart, top referers, device types, and browser breakdowns.
- **Real-time updates via SSE:** Authenticated Server-Sent Events stream (`/api/realtime/events`) pushes link creations, edits, deletions, and live click increments to the owner's dashboard without polling.
- **Authentication & email flows:** JWT auth, registration with 6-digit salted SHA-256 email OTP (15-minute expiry, 5-attempt limit, 60-second resend cooldown), and password reset via SMTP.
- **End-to-end type safety:** Rust DTOs and SSE event payloads export TypeScript definitions into `frontend/src/bindings/` via `ts-rs`.

## Architecture

### Production Request Flow

```text
Browser / Client
       │  HTTPS :443 / HTTP :80
       ▼
  kamal-proxy          (TLS via Let's Encrypt, zero-downtime swaps, unbuffered SSE)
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

- **Async analytics pipeline (`src/workers/click_tracker.rs`):** Redirect latency stays decoupled from analytics writes. Bot/preview user agents (Telegram, Slack, Discord, Googlebot, `curl`, etc.) are skipped; real clicks are written inside a single DB transaction that inserts into `clicks` and increments `links.clicks_count`, then emits a `link.clicked` event on the real-time bus.
- **User-scoped SSE (`src/realtime.rs`, `src/controllers/realtime.rs`):** Events are published into a shared `tokio::sync::broadcast` channel stored in Loco's `AppContext.shared_store` and filtered server-side by `user_id` before serialization. Slow subscribers that lag behind the ring buffer receive a `resync` event; the frontend (`frontend/src/realtime/RealtimeContext.tsx`) applies a 1–3s random jitter before refetching TanStack Query caches to avoid thundering herds.
- **Worker execution modes:** Production currently uses `workers.mode: BackgroundAsync` (in-process async tasks for minimal footprint). If durable retries or long-running jobs are needed later, switching `config/production.yaml` to `BackgroundQueue` persists jobs in SQLite, Postgres, or Redis without changing worker code.

## Project Layout

```text
.
├── config/                  # Loco env configs (development, test, production) + Kamal deploy.yml
├── migration/               # Sea-ORM database migrations (users, links, clicks)
├── src/
│   ├── app.rs               # Loco Hooks: routes, SharedStore bus, workers, tasks, graceful shutdown
│   ├── controllers/         # HTTP handlers: auth, links, redirect (+ QR), realtime (SSE)
│   ├── dtos/                # Typed JSON request/response DTOs with #[derive(TS)]
│   ├── mailers/             # Welcome/OTP, password reset, and magic-link email templates
│   ├── models/              # Domain logic (users, links, clicks) + generated _entities
│   ├── realtime.rs          # In-memory user-scoped pub/sub event bus
│   ├── tasks/               # CLI tasks (user:create, user:delete)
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
| `GET /qr/{slug}` | Public | Dynamic SVG QR code for `{base_url}/s/{slug}` |
| `GET /_health` | Public | Loco healthcheck used by `kamal-proxy` |
| `POST /api/links` | Optional JWT | Create a guest link or an authenticated link with full options |
| `GET /api/links` | JWT | Paginated list of the user's links (`page`, `page_size`, `search`, `status`) |
| `GET / PATCH / DELETE /api/links/{id}` | JWT | Fetch, update, or delete an owned link |
| `GET /api/links/{id}/analytics` | JWT | Last-30-days click metrics and breakdowns for an owned link |
| `GET /api/links/{slug}/preview` | Public | Safe destination & status preview without recording a click |
| `GET /api/realtime/events` | JWT | Authenticated SSE stream (`link.created`, `link.updated`, `link.deleted`, `link.clicked`, `resync`) |
| `POST /api/auth/register` | Public | Register account and issue 6-digit email verification OTP |
| `POST /api/auth/verify` | Public | Verify 6-digit OTP and return JWT |
| `POST /api/auth/resend-verification-mail` | Public | Re-issue verification OTP (60s cooldown) |
| `POST /api/auth/login` | Public | Authenticate verified user and return JWT |
| `POST /api/auth/forgot` / `reset` | Public | Request password reset email / complete reset |
| `GET /api/auth/current` | JWT | Return current authenticated user |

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

### 2. Start the backend

```sh
cargo loco start
```

The server listens on `http://localhost:5150`, automatically creates `shortener_development.sqlite`, and runs pending migrations.

> **Development email & OTP:** `config/development.yaml` sets `mailer.stub: true`, so no local SMTP server is required. When registering locally, the 6-digit verification OTP is logged directly to the backend console (`issued email verification OTP (non-production)`).

### 3. Frontend hot reload (optional)

For active frontend work, run the Vite dev server alongside `cargo loco start`:

```sh
cd frontend
npm run dev
```

Vite serves on `http://localhost:5173` and proxies `/api`, `/api/realtime` (unbuffered), `/s`, and `/qr` to `http://localhost:${PORT:-5150}`.

### CLI Tasks

```sh
cargo loco task                                                                    # List tasks
cargo loco task user:create email:alice@example.com name:"Alice" password:"secret" # Create user
cargo loco task user:delete pid:<user-pid> force:true                              # Delete user
```

## Testing & Quality Checks

```sh
# Backend formatting, linting, and full test suite (models, requests, SSE, workers, tasks)
cargo fmt --all -- --check
cargo clippy --all-targets -- -D warnings
cargo test

# Frontend typecheck & production build
cd frontend
npm run typecheck
npm run build
```

Running `cargo test` also triggers `ts-rs` export tests, keeping `frontend/src/bindings/` in sync with Rust DTOs.

## Production Deployment (Kamal 2)

This repository includes a production-ready [Dockerfile](Dockerfile) and [config/deploy.yml](config/deploy.yml) for deploying to a single Linux VPS with **Kamal 2**:

- **Native cross-compilation in Docker:** The multi-stage `Dockerfile` runs Node and `rustc` natively on `$BUILDPLATFORM` (e.g., Apple Silicon `arm64`) using `gcc-x86-64-linux-gnu` / `gcc-aarch64-linux-gnu` and BuildKit cache mounts, avoiding QEMU segfaults and slow emulated Rust builds when targeting `amd64` servers.
- **Persistent SQLite storage:** Mounted at `/app/data/shortener.sqlite` via the `shortener_data:/app/data` Docker volume.
- **Unbuffered SSE:** `config/deploy.yml` sets `proxy.buffering.responses: false` so `kamal-proxy` streams SSE events immediately alongside automatic Let's Encrypt HTTPS.

### Required Configuration

`config/production.yaml` intentionally omits defaults for sensitive values and fails fast at boot if any required variable is missing.

1. Copy `.kamal/secrets.example` to `.kamal/secrets` (git-ignored) and set:
   - `JWT_SECRET` — random 32-byte hex secret (`openssl rand -hex 32`)
   - `APP_IP_SALT` — separate random 32-byte hex secret for IP & OTP hashing
   - `MAILER_USER` / `MAILER_PASSWORD` — SMTP credentials
   - `KAMAL_REGISTRY_PASSWORD` — container registry token (e.g., GHCR PAT)
2. Update server host, domain, registry username, and `env.clear` (`APP_BASE_URL`, `APP_MAIL_FROM`, `MAILER_HOST`, `MAILER_PORT`, `MAILER_SECURE`) in `config/deploy.yml`.
3. Provision and deploy:

```sh
kamal setup   # First-time deploy (configures Docker, kamal-proxy, SSL, and app)
kamal deploy  # Subsequent zero-downtime releases
```
