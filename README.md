# Prowider — Lead Generation & Automatic Distribution System

A reliable full-stack lead generation, automatic multi-provider distribution, real-time monitoring, and webhook-driven subscription platform built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Prisma ORM**, and **Neon (PostgreSQL, Functions, Object Storage, Realtime)**.

- **Live Demo URL**: https://prowider-azure.vercel.app
- **GitHub Repository**: https://github.com/KARTIKPATHADE/prowider
- **API Reference**: [docs/API.md](./docs/API.md)

---

## Key Features & Routes

| Route | Purpose | Access |
| --- | --- | --- |
| `/` | Architecture & allocation rules overview | Public |
| `/request-service` | Customer enquiry form with duplicate `(mobileNumber, serviceId)` prevention, optional Neon Object Storage file upload (`uploads` bucket), and built-in smart service suggestion (`/api/ai/triage`) | Public |
| `/dashboard` | 8-provider common testing dashboard with search, service filter, pagination, presigned attachment downloads, SSE auto-updates, and Neon Realtime live status | Public |
| `/test-tools` | Automated concurrency tests (1/10/20 simultaneous leads), webhook simulator, provider active toggles, pending allocation & failed notification recovery, live DB invariants, and Neon free stack verifier | Protected (`TEST_TOOLS_SECRET`) |

---

## Initial Domain Topology (Seeded in PostgreSQL)

All 3 services, 8 providers, monthly lead quotas (`10`), and mandatory/rotating allocation rules are persisted in PostgreSQL (`services`, `providers`, `service_provider_rules`):

| Service | Mandatory Provider(s) | Rotating Pool (Remaining Slots) | Total Assigned |
| --- | --- | --- | --- |
| **Service 1** | Provider 1 | Providers 2, 3, 4 (picks 2 fairly) | **3 providers** |
| **Service 2** | Provider 5 | Providers 6, 7, 8 (picks 2 fairly) | **3 providers** |
| **Service 3** | Providers 1, 4 | Providers 2, 3, 5, 6, 7, 8 (picks 1 fairly) | **3 providers** |

- **Providers 1–4**: Service 1 and Service 3 (`monthlyQuota = 10`)
- **Providers 5–8**: Service 2 and Service 3 (`monthlyQuota = 10`)

---

## Database Design (`prisma/schema.prisma`)

All application state, allocation rules, rotation cursors, quotas, webhook events, and notification logs live in **PostgreSQL** (no SQLite, JSON files, or in-memory state):

1. **`services`** — Stores the 3 services, `requiredProviders` (`3`), and `rotationCursor` (persisted round-robin index across server restarts).
2. **`providers`** — Stores the 8 providers, `isActive`, `subscriptionStatus`, `monthlyQuota` (`10`), `remainingQuota`, `cycleLeadsReceived`, `totalLeadsReceived`, and SQL `CHECK` constraints (`remainingQuota >= 0`, `remainingQuota <= monthlyQuota`, `cycleLeadsReceived >= 0`).
3. **`service_provider_rules`** — Persists each provider's offered services and role (`MANDATORY` vs `ROTATING`) plus deterministic `rotationOrder`, protected by `UNIQUE(serviceId, providerId)`.
4. **`leads`** — Customer enquiries with normalized `mobileNumber`, optional `attachmentKey` (Neon Object Storage key), `status` (`ALLOCATED` | `PENDING_ALLOCATION`), and `pendingReason`. Enforces **`UNIQUE(mobileNumber, serviceId)`** at the PostgreSQL index level so simultaneous duplicate enquiries for the same mobile + service fail cleanly (`409 Conflict`) while different services for the same mobile succeed.
5. **`lead_assignments`** — Links each allocated lead to its 3 providers (`MANDATORY` / `ROTATING`), protected by **`UNIQUE(leadId, providerId)`** so a provider can never receive the same lead twice.
6. **`notification_logs`** — One log per assignment (`UNIQUE(leadAssignmentId)`) tracking `EMAIL` status (`PENDING`, `SENT`, `FAILED`), `attemptCount`, and `lastError`. Retrying failed notifications updates `notification_logs` without ever duplicating `lead_assignments`.
7. **`subscription_payments`** — Tracks subscription checkout orders starting in `PENDING` status (`gatewayOrderId` unique).
8. **`payment_events`** — Immutable webhook audit log with **`UNIQUE(eventId)`** to prevent duplicate webhook processing.
9. **`realtime_events`** — Database-backed event stream powering Server-Sent Events (`/api/events`) across multiple serverless instances.

---

## Lead Distribution & Concurrency Architecture

1. **Pre-insert Canonical Row Locking (Zero Deadlocks)**:
   Inside `submitEnquiryAndAllocate` (`src/lib/lead-service.ts`), every transaction acquires row-level `SELECT ... FOR UPDATE` locks in strict stratified order **before** inserting into `leads`:
   - Lock the target `services` row (`FOR UPDATE`) — prevents PostgreSQL `FOR KEY SHARE` -> `FOR UPDATE` foreign-key lock-upgrade deadlocks under simultaneous bursts.
   - Lock all candidate `providers` rows (`ORDER BY id ASC FOR UPDATE`) — prevents cross-service cycles when Service 1 and Service 3 share Provider 1, 2, 3, or 4.
2. **All-or-Nothing Rule Enforcement**:
   - Mandatory providers must all be active with `remainingQuota > 0`.
   - Exactly `3` distinct providers must be eligible (`mandatory + rotating` via `rotationCursor`).
   - If a mandatory provider is inactive/exhausted or fewer than the required rotating providers are eligible, **zero** `lead_assignments` are created and no quotas or cursors are modified; the lead is saved as `PENDING_ALLOCATION` with an explicit `pendingReason`.
3. **Database-Backed Real-Time Updates**:
   - `GET /api/events` streams committed `realtime_events` over `text/event-stream` (SSE) with `Last-Event-ID` resumption, automatically updating `/dashboard` across tabs without refreshing.

---

## Webhook Security & Duplicate Prevention

- **Server-Controlled Activation**: `POST /api/subscribe` creates a `PENDING` payment record only. Subscriptions never activate from frontend calls.
- **HMAC-SHA256 Signature Validation**: `POST /api/webhook/payment-success` verifies `x-webhook-signature` against the raw request body using `crypto.timingSafeEqual` and server-only `WEBHOOK_SECRET`. Invalid signatures are logged (`signatureValid: false`) and rejected with `401 Unauthorized` without consuming `eventId`.
- **Atomic Idempotency (`409 Conflict` on Replay)**: Verified events execute `INSERT INTO "payment_events" (...) ON CONFLICT ("eventId") DO NOTHING RETURNING "id"` inside the provider-locked transaction. Repeated deliveries of an already-processed `eventId` insert 0 rows, leave `remainingQuota` untouched, and return `409 Conflict`.
- **Protected Testing Console**: `/test-tools` and `/api/test-tools/*` require a server-verified `TEST_TOOLS_SECRET` (`HttpOnly` HMAC-signed session cookie `prowider_test_session` or `x-test-tools-key` header) so ordinary visitors cannot trigger simulated webhooks or activate subscriptions.

---

## Local Installation & Setup

### Prerequisites
- **Node.js** 22+ (tested on Node.js 26.x)
- **Neon CLI** (`npm i -g neon@latest`) linked to a Neon project with Free-tier `postgres`, `object-storage`, `functions`, and `realtime` enabled (or local PostgreSQL for core lead/webhook flows)

### Steps

1. **Clone and install dependencies**
   ```bash
   git clone https://github.com/KARTIKPATHADE/prowider.git
   cd prowider
   npm install
   ```

2. **Provision Neon services & pull environment variables**
   ```bash
   neon deploy
   ```
   Or copy `.env.example` to `.env.local` and configure:
   - `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — Neon pooled & direct PostgreSQL connection strings
   - `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` — Deployed Neon Functions metadata
   - `NEON_REALTIME_URL`, `NEON_REALTIME_SECRET` — Neon Realtime WebSocket & sealing secret
   - `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` — Neon Object Storage (`uploads` bucket)
   - `NEON_AI_GATEWAY_BASE_URL`, `NEON_AI_GATEWAY_TOKEN` — Optional Neon AI Gateway credentials (`/api/ai/triage` automatically uses free rule-based service classification when omitted or unfunded)
   - `WEBHOOK_SECRET` — Random hex/base64 secret (minimum 16 characters)
   - `TEST_TOOLS_SECRET` — Evaluator access key for `/test-tools` (minimum 8 characters)

3. **Generate Prisma Client, apply migrations, and seed initial data**
   ```bash
   npx prisma generate
   npm run db:migrate
   npm run db:seed
   ```

4. **Run the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

5. **Run automated tests**
   ```bash
   # Unit tests (allocation rules, rotation fairness, validation, HMAC security)
   npm test

   # Neon stack integration verification
   npx tsx tests/neon-verify.ts

   # Full 8-step live E2E suite (against running local or deployed server)
   npx tsx tests/e2e-verify.ts
   ```

---

## Deployment Details (Vercel + Neon)

1. Deployed on **Vercel** (`prowider`) using Node.js 26.x runtime (`pg` pool + `@vercel/functions` `attachDatabasePool`).
2. Backed by **Neon Free Tier** (`BooKmyPackers`, branch `production`, `aws-ap-southeast-1`, Postgres 18):
   - **Postgres** (`neondb`), **Functions** (`hello` from `hello.ts`), **Object Storage** (private `uploads` bucket via `files-sdk/neon`), and **Realtime** (`@neon/realtime`), plus zero-cost built-in service classification fallback in `/api/ai/triage` (optional Neon AI Gateway when funded).
3. `WEBHOOK_SECRET`, `TEST_TOOLS_SECRET`, and the Neon environment variables are configured on Vercel (`production`).
4. Build pipeline runs `prisma generate && next build`.

---

## API Endpoints Summary

See [docs/API.md](./docs/API.md) for full request/response schemas and status codes:
- `GET /api/health` — Database health check
- `POST /api/enquiries` & `GET /api/enquiries` — Submit & list customer enquiries
- `GET /api/dashboard` — Filtered, searched, paginated 8-provider dashboard query
- `GET /api/events` — Real-time SSE stream (`text/event-stream`)
- `POST /api/subscribe` — Create `PENDING` subscription payment
- `POST /api/webhook/payment-success` — Signature-verified, idempotent payment webhook
- `POST / GET / DELETE /api/storage/attachments` — Neon Object Storage upload, presigned download/list, and cleanup
- `GET / POST /api/ai/triage` — Smart service triage (free rule-based classifier or optional Neon AI Gateway)
- `GET / POST /api/realtime/seal` — Neon Realtime query sealing tokens
- `GET / POST /api/neon/verify` — Unified probe across Neon services and triage
- `POST/GET/DELETE /api/test-tools/auth`, `GET /api/test-tools/state`, `POST /api/test-tools/simulate-webhook`, `PATCH /api/test-tools/providers/[id]`, `POST /api/test-tools/retry`, `POST /api/test-tools/reset` — Protected testing & recovery endpoints
