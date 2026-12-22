# Prowider API Documentation

All endpoints are served under Next.js App Router API routes backed by PostgreSQL (`Prisma ORM` + `pg` connection pool).

---

## 1. Customer Enquiries & Distribution

### `POST /api/enquiries`
Submits a customer enquiry, enforces duplicate `(mobileNumber, serviceId)` uniqueness at the PostgreSQL level, and atomically distributes the lead to **exactly 3 providers** (or marks it `PENDING_ALLOCATION` with a reason if a mandatory provider or required rotating pool is unavailable).

**Request Body (`application/json`)**
```json
{
  "customerName": "Aarav Sharma",
  "mobileNumber": "9999999999",
  "city": "Pune",
  "serviceType": "SERVICE_1",
  "description": "Need end-to-end service assistance in Pune.",
  "attachmentKey": "enquiries/optional-object-key.txt"
}
```
> Note: `serviceType` accepts `"SERVICE_1"`, `"SERVICE_2"`, `"SERVICE_3"` (or `"Service 1"`, `"Service 2"`, `"Service 3"`). Mobile numbers are normalized (e.g., `+91 999-999-9999` -> `9999999999`), and `attachmentKey` is optional (returned by `POST /api/storage/attachments`).

**Responses**
- `201 Created`: Lead persisted and distributed (or marked `PENDING_ALLOCATION` with `pendingReason`).
```json
{
  "ok": true,
  "lead": {
    "id": "cm...",
    "customerName": "Aarav Sharma",
    "mobileNumber": "9999999999",
    "city": "Pune",
    "serviceCode": "SERVICE_1",
    "serviceName": "Service 1",
    "status": "ALLOCATED",
    "pendingReason": null
  },
  "assignedProviders": [
    { "id": 1, "name": "Provider 1", "role": "MANDATORY" },
    { "id": 2, "name": "Provider 2", "role": "ROTATING" },
    { "id": 3, "name": "Provider 3", "role": "ROTATING" }
  ],
  "notifications": [
    { "providerId": 1, "status": "SENT", "attemptCount": 1 },
    { "providerId": 2, "status": "SENT", "attemptCount": 1 },
    { "providerId": 3, "status": "SENT", "attemptCount": 1 }
  ]
}
```
- `400 Bad Request`: Validation error (`VALIDATION_ERROR` with `fieldErrors`).
- `409 Conflict`: Duplicate mobile number for the same service (`DUPLICATE_ENQUIRY`). Submitting the same mobile number for a **different** service is permitted and returns `201 Created`.

### `GET /api/enquiries`
Returns the 20 most recent enquiries with service and assigned provider summaries.

---

## 2. Provider Dashboard & Real-Time SSE

### `GET /api/dashboard`
Queries live PostgreSQL state for all 8 providers, platform totals, persisted service rotation cursors, and filtered/paginated leads per provider.

**Query Parameters**
- `search` *(optional)*: Case-insensitive filter on `customerName`, `mobileNumber`, `city`, or `description`.
- `service` *(optional)*: `ALL`, `SERVICE_1`, `SERVICE_2`, or `SERVICE_3`.
- `providerId` *(optional)*: `1..8` to scope to a single provider.
- `page` *(optional, default `1`)*: 1-based page number.
- `pageSize` *(optional, default `5`, max `25`)*: Leads per provider page.

### `GET /api/events`
Server-Sent Events (`text/event-stream`) endpoint backed by PostgreSQL `realtime_events`. Supports `Last-Event-ID` / `?sinceId=` for seamless reconnection across serverless function instances. Emits:
- `ready`
- `lead.allocated`
- `lead.pending`
- `provider.updated`
- `payment.updated`
- `notification.updated`

---

## 3. Subscriptions & Payment Webhooks

### `POST /api/subscribe`
Initiates a subscription purchase by creating a **`PENDING`** `SubscriptionPayment` record in PostgreSQL. **Does not** activate the provider or reset their quota.

**Request Body**
```json
{
  "providerId": 1,
  "planName": "Monthly Pro Plan (10 Leads)"
}
```

**Response (`201 Created`)**
```json
{
  "ok": true,
  "message": "Pending subscription payment created. Subscription activates and quota resets to 10 only after a verified payment webhook.",
  "payment": {
    "paymentId": "cm...",
    "gatewayOrderId": "ord_...",
    "providerId": 1,
    "amountInr": 999,
    "currency": "INR",
    "status": "PENDING"
  }
}
```

### `POST /api/webhook/payment-success`
Simulates a payment gateway webhook callback.
- **Required Header**: `x-webhook-signature: sha256=<hmac-sha256-hex-of-raw-body>` computed using `WEBHOOK_SECRET`.
- **Idempotency**: Uses PostgreSQL `UNIQUE("eventId")` (`INSERT ... ON CONFLICT DO NOTHING`) so repeated deliveries of the same `eventId` are rejected (`409 Conflict`) and never reset quotas twice.

**Request Body**
```json
{
  "eventId": "evt_123456",
  "eventType": "payment.succeeded",
  "providerId": 1,
  "paymentId": "cm..."
}
```
> Supports `eventType`: `"payment.succeeded"` (activates subscription + resets `remainingQuota` to `10` + sets `cycleLeadsReceived = 0`) or `"payment.failed"` (records failed history with `failureReason`, leaves quota untouched).

**Responses**
- `200 OK`: Verified event processed (`SUBSCRIPTION_ACTIVATED` or `PAYMENT_FAILED_RECORDED`).
- `401 Unauthorized`: Invalid or missing `x-webhook-signature` (`INVALID_SIGNATURE`; logged in `payment_events`).
- `409 Conflict`: Duplicate `eventId` rejected (`DUPLICATE_WEBHOOK_EVENT`).

---

## 4. Protected Testing & Recovery Endpoints (`/api/test-tools/*`)

All `/api/test-tools/*` endpoints (except `auth`) require either:
- Signed `HttpOnly` cookie `prowider_test_session` obtained via `POST /api/test-tools/auth`, **or**
- Header `x-test-tools-key: <TEST_TOOLS_SECRET>` / `Authorization: Bearer <TEST_TOOLS_SECRET>`.

Unauthenticated requests receive `401 Unauthorized`.

- `GET /api/test-tools/auth` — Checks whether current session cookie/header is authenticated.
- `POST /api/test-tools/auth` — Verifies `{ "accessKey": "..." }` against `TEST_TOOLS_SECRET` and issues signed `HttpOnly` cookie.
- `DELETE /api/test-tools/auth` — Clears session cookie.
- `GET /api/test-tools/state` — Returns all 8 providers, 3 service cursors, pending allocations, failed notifications, payment/webhook history, and 6 live PostgreSQL invariant checks.
- `POST /api/test-tools/simulate-webhook` — Server-signs and executes `success`, `failed`, `duplicate`, or `invalid_signature` webhook tests.
- `PATCH /api/test-tools/providers/[id]` — Toggles provider `isActive` (`true`/`false`) or adjusts quota for testing.
- `POST /api/test-tools/retry` — Retries `allocations`, `notifications`, or `all`. Retrying failed notifications never duplicates `lead_assignments`.
- `POST /api/test-tools/reset` — Resets test leads/payments and restores all 8 providers to Active with quota `10` and rotation cursors `0`.

---

## 5. Health Check

### `GET /api/health`
Runs `SELECT 1` against PostgreSQL and returns `{ "ok": true, "status": "healthy", "database": "postgresql" }`.

---

## 6. Neon Services Endpoints (Storage, AI Gateway, Realtime, Diagnostics)

### `/api/storage/attachments`
Manages customer requirement attachments stored in the private Neon Object Storage bucket (`uploads`) via `files-sdk/neon`:
- **`POST /api/storage/attachments`**: Accepts `multipart/form-data` (`file` field) or JSON (`{ fileName, contentType?, content }`), up to `5 MB`. Returns `201 Created` with `{ ok: true, bucket: "uploads", key, presignedUrl, sizeBytes }`.
- **`GET /api/storage/attachments`**:
  - With `?key=<objectKey>`: Returns a short-lived presigned URL (`{ ok: true, key, presignedUrl }`), or streams raw bytes when `&download=1` is passed.
  - Without `key`: Lists objects under `?prefix=` (default `"enquiries/"`).
- **`DELETE /api/storage/attachments?key=<objectKey>`**: Deletes the specified object from `uploads`.

### `/api/ai/triage`
Provides service-tier recommendation (`SERVICE_1`, `SERVICE_2`, or `SERVICE_3`) and summary for customer requirements. Automatically uses the zero-cost built-in rule classifier (`free-rule-classifier`) on free Neon plans without prepaid AI Gateway credits, or Neon AI Gateway (`neon-ai-gateway`) if funded:
- **`GET /api/ai/triage`**: Returns `{ ok: true, mode, totalCount, enabledCount, models }`.
- **`POST /api/ai/triage`**: Accepts `{ description, city?, modelId? }`. Always returns `200 OK` with `{ ok: true, mode, modelId, suggestedService, summary }`.

### `GET / POST /api/realtime/seal`
Uses `@neon/realtime/server` (`createRealtime`, `rawSql`) to issue signed capability tokens (`{ ok: true, url, dbName, sealedProviders, sealedLeads }`) for live dashboard subscriptions.

### `GET / POST /api/neon/verify`
Runs live diagnostics across the active free-tier Neon services (`postgres`, `functions`, `objectStorage`, `realtime`) plus `triage` and returns per-service health and metadata.
