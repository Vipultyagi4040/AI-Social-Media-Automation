# PostPilot — AI-Powered Social Media Content & Publishing Automation Platform

> **Core promise:** AI drafts, a human approves, a reliable queue publishes, and nothing is published twice.

PostPilot is a full-stack TypeScript application built for generating platform-tailored Facebook and Instagram content, validating claims before human review, enforcing approval gates, and executing reliable background publishing via BullMQ + Redis + PostgreSQL.

---

## Features

- **AI Content Generation & LangGraph Orchestration**
  - Structured JSON generation validated with Zod (`caption`, `5–15 hashtags`, `CTA`) tailored per platform (`Facebook` longer storytelling copy with fewer hashtags; `Instagram` visual-first copy under 2,200 chars with more hashtags and emojis).
  - Supports **Anthropic Claude**, **OpenAI**, and **Google Gemini** via `LLM_PROVIDER`.
  - LangGraph-style `generate -> validate -> auto_revise (max 2 loops) -> return` orchestration pipeline.
  - Partial or full regeneration (`all`, `caption`, `hashtags`, `cta`) with custom instructions (e.g. `"make it shorter"`).
  - Full version history (`post_versions`) storing prompt, model name, source (`AI` / `MANUAL`), and validation results.
- **2-Layer Unsupported Claims Validation**
  - **Layer 1 (Deterministic Rules):** Fast regex scanner catching absolute guarantees (`"100% effective"`, `"risk-free"`), medical/cure claims, financial return guarantees, unverified certifications/awards, `#1` superlatives, and fake scarcity/stats unless backed by the business profile.
  - **Layer 2 (LLM Audit):** Verifies generated copy against the provided business description and returns `{ claim, reason, severity }`.
  - High-severity claims block approval (`HTTP 422`) until edited or explicitly overridden with a logged justification (`OVERRIDE` event).
- **Human-in-the-Loop Approval System**
  - Strict lifecycle: `DRAFT -> PENDING_APPROVAL -> APPROVED | REJECTED`.
  - Rejections require a reason.
  - Editing an `APPROVED` post automatically resets status to `PENDING_APPROVAL` and cancels any queued/scheduled jobs.
  - Immutable `approval_events` audit trail capturing actor, action, timestamp, comment, and content snapshot.
- **Reliable Background Publishing & 6-Layer Idempotency**
  - Separate worker process (`apps/api/src/worker.ts`) consuming BullMQ jobs from Redis.
  - Independent per-platform jobs (`FACEBOOK`, `INSTAGRAM`) supporting **Publish Now** and **Schedule** (stored in UTC, displayed in user's timezone).
  - Automatic retries (up to 4 attempts with exponential backoff: 5s base) and manual **Retry** / **Cancel** controls.
  - Boot reconciliation re-enqueues `SCHEDULED` / `QUEUED` jobs from PostgreSQL if Redis state was flushed.
  - **MockProvider** (clearly labelled `"MOCK – no real post is made"`) with runtime **Force Fail** toggle and configurable failure rate, plus optional **MetaGraphProvider**.
- **SaaS Dashboard & Bonus Capabilities**
  - KPI cards, 7-day publishing chart, success vs failure ratio, **Server-Sent Events (`GET /api/jobs/stream`)** with 5s polling fallback, inline highlighted compliance warnings, Instagram 2,200-char counter, confirmation dialogs, and dark mode.
  - **A/B Caption Variants (`POST /api/posts/:id/variants`):** Generate 3 distinct claim-checked caption options (`Storytelling`, `Benefit-Led`, `Question Hook`) and apply one with a click.
  - **Content Calendar (`/calendar`):** Monthly visual schedule of upcoming, published, and failed jobs.
  - **Best-Time-to-Post Suggestions:** Quick local-time peak slot presets in the Schedule panel.
  - **Audit Log CSV Export (`GET /api/posts/:id/history/export`):** Download post approval history with formula-injection neutralization.
  - **Playwright Browser E2E:** Full browser flow test (`npm run test:e2e -w @postpilot/web`).

---

## Technology Stack

- **Frontend:** React 18, Vite, TypeScript, React Router, Tailwind CSS, TanStack Query, Lucide Icons
- **Backend:** Node.js, Express, TypeScript, Zod, Pino, Helmet, CORS, Express Rate Limit, bcryptjs, JWT (`httpOnly` cookies)
- **Database & ORM:** PostgreSQL 16 + Prisma ORM
- **Queue & Worker:** BullMQ + Redis 7 (`ioredis`)
- **AI Orchestration:** `@langchain/langgraph` + Anthropic / OpenAI / Gemini APIs
- **Testing & CI:** Vitest, Supertest, React Testing Library, GitHub Actions

---

## Architecture

```text
[React Frontend (Vite)] --HTTPS/JSON (httpOnly JWT)--> [Express API Server]
                                                          |          |
                                                          |          +--> [LLM Provider (Anthropic / OpenAI / Gemini)]
                                                          v
                                                    [PostgreSQL] <--- [BullMQ Worker (Separate Process)] ---> [Publishing Provider (Mock / Meta)]
                                                          ^                     ^
                                                          |                     |
                                                          +-------[Redis]-------+
```

### Monorepo Structure

```text
├── apps/
│   ├── api/                 # Express API + separate BullMQ worker + Prisma schema/migrations
│   └── web/                 # React (Vite) SPA frontend
├── packages/
│   └── shared/              # Shared TypeScript DTOs, Zod schemas, Layer 1 claims rules, state machine
├── docker-compose.yml       # frontend, api, worker, postgres, redis
├── .env.example             # Safe environment template
└── .github/workflows/ci.yml # Lint, typecheck, build, and automated tests
```

---

## Demo Login Credentials

- **Email:** `demo@postpilot.app`
- **Password:** `Demo@12345`

*(Automatically seeded on startup/migration via `apps/api/src/db/seed.ts`.)*

---

## Setup & Installation

### Option 1: Docker Compose (Recommended — One Command)

1. Copy `.env.example` to `.env` and add your LLM API key (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `GEMINI_API_KEY`) matching `LLM_PROVIDER`:
   ```bash
   cp .env.example .env
   ```
2. Start all 5 services (`postgres`, `redis`, `api`, `worker`, `frontend`):
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:5173`. Migrations and demo user seeding run automatically when the `api` container starts.

### Option 2: Manual Local Development

**Prerequisites:** Node.js 22+, PostgreSQL 16+, Redis 7+.

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env` at the repository root (point `DATABASE_URL` and `REDIS_URL` to `localhost`):
   ```env
   DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postpilot
   REDIS_URL=redis://localhost:6379
   ```
3. Generate Prisma client, run migrations, and seed demo account:
   ```bash
   npm run db:generate -w @postpilot/api
   npm run db:migrate -w @postpilot/api
   npm run db:seed -w @postpilot/api
   ```
4. Start shared watcher, API, worker, and frontend concurrently:
   ```bash
   npm run build -w @postpilot/shared
   npm run dev
   ```

---

## Environment Variables (`.env.example`)

| Variable | Description | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@db:5432/postpilot` |
| `REDIS_URL` | Redis connection string for BullMQ & mock config | `redis://redis:6379` |
| `PORT` | Express API port | `4000` |
| `JWT_SECRET` | Secret for signing `httpOnly` JWT cookies (min 32 chars in production) | `<generate-a-random-32-plus-char-secret>` |
| `FRONTEND_URL` | Allowed CORS origin | `http://localhost:5173` |
| `WORKER_CONCURRENCY` | BullMQ worker concurrency | `5` |
| `LLM_PROVIDER` | `anthropic` \| `openai` \| `gemini` | `anthropic` |
| `ANTHROPIC_API_KEY` | Anthropic API key | — |
| `OPENAI_API_KEY` | OpenAI API key | — |
| `GEMINI_API_KEY` | Google Gemini API key | — |
| `LLM_MODEL` | Optional model override | Provider default |
| `PUBLISH_PROVIDER` | `mock` \| `meta` | `mock` |
| `MOCK_FAILURE_RATE` | Simulated mock failure probability (`0`–`1`) | `0.3` |
| `META_PAGE_ACCESS_TOKEN` | Optional Meta Graph API token | — |
| `META_IG_USER_ID` | Optional Instagram Business User ID | — |
| `DEMO_USER_EMAIL` | Seeded demo user email | `demo@postpilot.app` |
| `DEMO_USER_PASSWORD` | Seeded demo user password | `Demo@12345` |

---

## API Overview

All responses return JSON. Errors follow a consistent structure:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "...",
    "details": [],
    "requestId": "..."
  }
}
```

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/login` | Authenticate demo user & set `httpOnly` JWT cookie |
| `POST` | `/api/auth/logout` | Clear auth cookie |
| `GET` | `/api/auth/me` | Current authenticated user |
| `GET` / `POST` | `/api/businesses` | List or create brand profiles |
| `PATCH` | `/api/businesses/:id` | Update a brand profile |
| `POST` | `/api/posts/generate` | Generate multi-platform draft via LangGraph + claims validation |
| `POST` | `/api/posts/:id/regenerate` | Regenerate `all` / `caption` / `hashtags` / `cta` with optional instruction |
| `PATCH` | `/api/posts/:id` | Manual edit (new version, re-validates, resets approval & cancels jobs) |
| `POST` | `/api/posts/:id/validate` | Re-run 2-layer claims validation |
| `POST` | `/api/posts/:id/submit` | Transition `DRAFT` / `REJECTED` -> `PENDING_APPROVAL` |
| `POST` | `/api/posts/:id/approve` | Approve post (`422` if high-severity blocked unless `overrideReason` given) |
| `POST` | `/api/posts/:id/reject` | Reject post (requires `reason`) |
| `GET` | `/api/posts/:id/history` | Approval & edit audit timeline |
| `POST` | `/api/posts/:id/publish` | Enqueue per-platform jobs (`403` if not `APPROVED`; `200` if deduplicated) |
| `GET` | `/api/posts` | List posts with status, platform, date, and search filters |
| `GET` | `/api/posts/:id` | Full post detail with versions, approval history, and jobs |
| `GET` / `GET :id` | `/api/jobs`, `/api/jobs/:id` | List jobs or inspect job attempts timeline & provider response |
| `POST` | `/api/jobs/:id/retry` | Manually re-queue a `FAILED` job |
| `POST` | `/api/jobs/:id/cancel` | Cancel a `QUEUED` or `SCHEDULED` job |
| `GET` | `/api/dashboard/stats` | KPI counts, 7-day chart series, and recent activity |
| `GET` / `PATCH` | `/api/settings/mock` | Read or toggle MockProvider `forceFail` & `failureRate` |
| `GET` | `/api/health` | Database and Redis connectivity check |

---

## Key Design Decisions

1. **6-Layer Idempotency Design**
   - **Deterministic Key:** `sha256(postId + platform + versionId + scheduledFor|now)`.
   - **Database Uniqueness:** Unique index on `publish_jobs(idempotency_key)`; duplicate publish requests return `HTTP 200` with the original job instead of creating duplicates.
   - **Queue Deduplication:** BullMQ `jobId` is set to the `idempotencyKey`.
   - **Transactional Worker Lock:** Worker runs `SELECT ... FROM publish_jobs WHERE id = $1 FOR UPDATE` inside a PostgreSQL transaction and skips if already `PUBLISHED`, `CANCELLED`, or if parent post is no longer `APPROVED`.
   - **Provider-Level Key:** `MockProvider` persists delivered keys in `provider_deliveries(idempotency_key)` and rejects repeat deliveries.
   - **Client Header:** Frontend sends `Idempotency-Key` on publish/schedule requests.

2. **Retries, Backoff & Redis Reconciliation**
   - BullMQ jobs use `attempts: 4` and `backoff: { type: 'exponential', delay: 5000 }`.
   - Each attempt writes a `job_attempts` row (`SUCCESS` or `FAILURE` with error and provider payload). Intermediate failures reset job status to `QUEUED` so the UI reflects retry state; exhausting `maxAttempts` marks the job `FAILED`.
   - On worker startup, `reconcileScheduledJobs()` scans PostgreSQL for `SCHEDULED` / `QUEUED` jobs whose BullMQ entry is absent (e.g., Redis restart) and re-enqueues them.

3. **Security & Isolation**
   - Passwords hashed with `bcryptjs`; JWTs stored in `httpOnly`, `SameSite=Lax` cookies.
   - Zod validation on every request body, query string, and LLM JSON output.
   - Helmet security headers, strict CORS (`FRONTEND_URL`), general + AI-specific rate limiting, and sanitized error responses (never exposing stack traces or API keys).

---

## Testing

Run all workspace test suites:
```bash
npm test
```

Run build, typecheck, and lint:
```bash
npm run build
npm run typecheck
npm run lint
```

### Automated Test Coverage Summary (27 tests across 5 suites)
- **Shared Unit Tests (`packages/shared/src/shared.test.ts` — 9 tests):** Layer 1 claims validator rules, post/job state machine transitions, Zod validation schemas.
- **AI & Orchestration Tests (`apps/api/tests/ai.test.ts` — 3 tests):** Invalid JSON retry handling, Zod schema failure fallback, LangGraph `auto_revise` compliance loop.
- **API Integration & Security Tests (`apps/api/tests/api.test.ts` — 8 tests):** Auth (`401`, `httpOnly` cookie), `400` validation errors, `403` unapproved publish guard, `422` claims block + override audit trail, `200` idempotent duplicate publish, edit-after-approval reset & job cancellation, deterministic idempotency keys.
- **Worker Tests (`apps/api/tests/worker.test.ts` — 4 tests):** Transactional `FOR UPDATE` locking, success attempt logging, non-final retry vs terminal `FAILED`, skipping `PUBLISHED` and `CANCELLED` jobs.
- **Frontend Tests (`apps/web/src/tests/app.test.tsx` — 3 tests):** Login demo credentials rendering, inline claim highlighting, blocking validation alerts, and status badges.

---

## Known Limitations

- **Mock Provider by Default:** Unless `PUBLISH_PROVIDER=meta` and valid Meta Graph credentials are configured, publishing runs against `MockProvider` (simulated delivery with configurable failure simulation).
- **Instagram Graph API Media Requirement:** Meta's real Instagram Graph API requires an image/video URL container; text-only posts are supported by `MockProvider`.
- **Hosting Cold Start:** Free-tier deployments (e.g., Render/Railway) may experience a ~30–60s cold start delay after inactivity.
