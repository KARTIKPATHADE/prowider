import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const BASE_URL = process.env.VERIFY_BASE_URL ?? 'http://127.0.0.1:3099';
const TEST_KEY = process.env.TEST_TOOLS_SECRET!;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET!;

assert.ok(TEST_KEY, 'TEST_TOOLS_SECRET must be set in .env.local');
assert.ok(WEBHOOK_SECRET, 'WEBHOOK_SECRET must be set in .env.local');

function signBody(rawBody: string): string {
  return 'sha256=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody, 'utf8').digest('hex');
}

async function api(path: string, init: RequestInit = {}, authorized = false) {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (authorized) {
    headers.set('x-test-tools-key', TEST_KEY);
  }
  const res = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

async function main() {
  console.log(`Running full E2E verification against ${BASE_URL}...`);

  // 1. Page routes load cleanly
  for (const path of ['/', '/request-service', '/dashboard', '/test-tools', '/api/health']) {
    const res = await fetch(`${BASE_URL}${path}`);
    assert.equal(res.status, 200, `Expected 200 on ${path}, got ${res.status}`);
  }
  console.log('✓ Step 1: All UI pages and /api/health returned HTTP 200');

  // 2. Ordinary visitors are blocked from protected test-tools endpoints
  const unauthState = await api('/api/test-tools/state');
  assert.equal(unauthState.status, 401);
  const unauthWebhookSim = await api('/api/test-tools/simulate-webhook', {
    method: 'POST',
    body: JSON.stringify({ mode: 'success', providerId: 1 }),
  });
  assert.equal(unauthWebhookSim.status, 401);
  console.log('✓ Step 2: Protected /api/test-tools/* routes reject unauthorized visitors with 401');

  // Reset DB cleanly before functional tests
  const reset1 = await api('/api/test-tools/reset', { method: 'POST' }, true);
  assert.equal(reset1.status, 200);

  // 3. Duplicate enquiry rule & cross-service support + mandatory/rotating assignment
  const dupPayload = {
    customerName: 'Aarav Test',
    mobileNumber: '9999999999',
    city: 'Pune',
    serviceType: 'SERVICE_1',
    description: 'Need home shifting service in Pune.',
  };
  const [d1, d2] = await Promise.all([
    api('/api/enquiries', { method: 'POST', body: JSON.stringify(dupPayload) }),
    api('/api/enquiries', { method: 'POST', body: JSON.stringify(dupPayload) }),
  ]);
  const statuses = [d1.status, d2.status].sort();
  assert.deepEqual(statuses, [201, 409], 'Simultaneous duplicate mobile+service must yield 201 and 409');

  const winner = d1.status === 201 ? d1.json : d2.json;
  const assignedIds = (winner.assignedProviders as Array<{ id: number }>).map((p) => p.id);
  assert.equal(assignedIds.length, 3);
  assert.ok(assignedIds.includes(1), 'Provider 1 must receive Service 1 lead');

  const diffSvc = await api('/api/enquiries', {
    method: 'POST',
    body: JSON.stringify({ ...dupPayload, serviceType: 'SERVICE_2' }),
  });
  assert.equal(diffSvc.status, 201, 'Same mobile for Service 2 must succeed');
  const s2Ids = (diffSvc.json.assignedProviders as Array<{ id: number }>).map((p) => p.id);
  assert.equal(s2Ids.length, 3);
  assert.ok(s2Ids.includes(5), 'Provider 5 must receive Service 2 lead');
  console.log('✓ Step 3: Simultaneous duplicate prevention, cross-service allowance, and mandatory rules passed');

  // 4. Service 3 fair rotation across all 6 rotating providers
  await api('/api/test-tools/reset', { method: 'POST' }, true);
  const s3RotatingOrder: number[] = [];
  for (let i = 0; i < 6; i++) {
    const res = await api('/api/enquiries', {
      method: 'POST',
      body: JSON.stringify({
        customerName: `S3 Customer ${i}`,
        mobileNumber: `980000000${i}`,
        city: 'Mumbai',
        serviceType: 'SERVICE_3',
        description: `Service 3 enquiry #${i}`,
      }),
    });
    assert.equal(res.status, 201);
    const providers = res.json.assignedProviders as Array<{ id: number; role: string }>;
    assert.deepEqual(
      providers.filter((p) => p.role === 'MANDATORY').map((p) => p.id),
      [1, 4]
    );
    s3RotatingOrder.push(providers.find((p) => p.role === 'ROTATING')!.id);
  }
  assert.deepEqual(s3RotatingOrder, [2, 3, 5, 6, 7, 8]);
  console.log('✓ Step 4: Service 3 mandatory [1,4] + persistent fair rotation [2,3,5,6,7,8] verified');

  // 5. Simultaneous 20-lead concurrency blast on Service 1 (Provider 1 quota=10)
  await api('/api/test-tools/reset', { method: 'POST' }, true);
  const burst20 = await Promise.all(
    Array.from({ length: 20 }, (_, idx) =>
      api('/api/enquiries', {
        method: 'POST',
        body: JSON.stringify({
          customerName: `Burst User ${idx}`,
          mobileNumber: `97000000${String(idx).padStart(2, '0')}`,
          city: 'Delhi',
          serviceType: 'SERVICE_1',
          description: `20-concurrent stress lead #${idx}`,
        }),
      })
    )
  );
  assert.equal(
    burst20.filter((r) => r.status >= 500).length,
    0,
    '20 simultaneous leads must produce zero 500 errors'
  );
  assert.equal(burst20.filter((r) => r.status === 201).length, 20);
  const allocatedBurst = burst20.filter(
    (r) => (r.json.lead as { status: string }).status === 'ALLOCATED'
  );
  const pendingBurst = burst20.filter(
    (r) => (r.json.lead as { status: string }).status === 'PENDING_ALLOCATION'
  );
  assert.equal(allocatedBurst.length, 10, 'Exactly 10 leads allocated before Provider 1 quota hits 0');
  assert.equal(pendingBurst.length, 10, 'Remaining 10 leads safely marked PENDING_ALLOCATION');

  const stateAfterBurst = await api('/api/test-tools/state', {}, true);
  const invariants = stateAfterBurst.json.invariants as { allHealthy: boolean };
  assert.equal(invariants.allHealthy, true, 'All 6 DB invariants must hold after 20-lead burst');
  const p1 = (stateAfterBurst.json.providers as Array<{ id: number; remainingQuota: number; totalLeadsReceived: number }>).find((p) => p.id === 1)!;
  assert.equal(p1.remainingQuota, 0);
  assert.equal(p1.totalLeadsReceived, 10);
  console.log('✓ Step 5: 20 simultaneous requests handled atomically (10 allocated, 10 pending, 0 quota overflow, all DB invariants healthy)');

  // 6. Subscription, webhook security, failed payment, duplicate rejection, and retry pending allocations
  const sub = await api('/api/subscribe', {
    method: 'POST',
    body: JSON.stringify({ providerId: 1 }),
  });
  assert.equal(sub.status, 201);
  const paymentId = (sub.json.payment as { paymentId: string }).paymentId;

  // Invalid signature must be rejected (401)
  const badWebhookPayload = JSON.stringify({
    eventId: 'evt_bad_sig',
    eventType: 'payment.succeeded',
    providerId: 1,
    paymentId,
  });
  const badSigRes = await api('/api/webhook/payment-success', {
    method: 'POST',
    headers: { 'x-webhook-signature': 'sha256=' + 'a'.repeat(64) },
    body: badWebhookPayload,
  });
  assert.equal(badSigRes.status, 401);

  // Valid failed payment webhook must not reset quota
  const failPayload = JSON.stringify({
    eventId: 'evt_fail_1',
    eventType: 'payment.failed',
    providerId: 1,
    paymentId,
    failureReason: 'Simulated insufficient balance',
  });
  const failRes = await api('/api/webhook/payment-success', {
    method: 'POST',
    headers: { 'x-webhook-signature': signBody(failPayload) },
    body: failPayload,
  });
  assert.equal(failRes.status, 200);
  assert.equal(failRes.json.providerRemainingQuota, 0);

  // Valid success webhook activates and resets quota to 10
  const okPayload = JSON.stringify({
    eventId: 'evt_ok_1',
    eventType: 'payment.succeeded',
    providerId: 1,
    paymentId,
  });
  const okSig = signBody(okPayload);
  const okRes = await api('/api/webhook/payment-success', {
    method: 'POST',
    headers: { 'x-webhook-signature': okSig },
    body: okPayload,
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.json.providerRemainingQuota, 10);

  // Also replenish rotating providers 2, 3, 4 so all 10 pending allocations can retry cleanly
  for (const pid of [2, 3, 4]) {
    const p = JSON.stringify({
      eventId: `evt_ok_p${pid}`,
      eventType: 'payment.succeeded',
      providerId: pid,
    });
    const r = await api('/api/webhook/payment-success', {
      method: 'POST',
      headers: { 'x-webhook-signature': signBody(p) },
      body: p,
    });
    assert.equal(r.status, 200);
  }

  // Retry pending allocations -> consumes Provider 1's quota down to 0
  const retryAlloc = await api(
    '/api/test-tools/retry',
    { method: 'POST', body: JSON.stringify({ action: 'allocations' }) },
    true
  );
  assert.equal(retryAlloc.status, 200);
  assert.equal((retryAlloc.json.allocations as { allocatedCount: number }).allocatedCount, 10);

  // Replay exact duplicate evt_ok_1 AFTER quota changed -> MUST return 409 and NOT reset quota back to 10!
  const dupWebhook = await api('/api/webhook/payment-success', {
    method: 'POST',
    headers: { 'x-webhook-signature': okSig },
    body: okPayload,
  });
  assert.equal(dupWebhook.status, 409);
  assert.equal(dupWebhook.json.providerRemainingQuota, 0, 'Duplicate webhook must not re-reset quota!');
  console.log('✓ Step 6: Webhook signature check, failed payment handling, quota reset, pending retry, and duplicate rejection verified');

  // 7. Inactive mandatory provider + Failed email notification recovery
  await api('/api/test-tools/reset', { method: 'POST' }, true);
  await api(
    '/api/test-tools/providers/5',
    { method: 'PATCH', body: JSON.stringify({ isActive: false }) },
    true
  );
  const inactiveS2 = await api('/api/enquiries', {
    method: 'POST',
    body: JSON.stringify({
      customerName: 'Inactive Rule Check',
      mobileNumber: '9600000001',
      city: 'Bengaluru',
      serviceType: 'SERVICE_2',
      description: 'Should stay pending because Provider 5 is inactive.',
    }),
  });
  assert.equal(inactiveS2.status, 201);
  assert.equal((inactiveS2.json.lead as { status: string }).status, 'PENDING_ALLOCATION');

  // Test failed notification + recovery without duplicate assignment
  const failNotifLead = await api(
    '/api/enquiries',
    {
      method: 'POST',
      body: JSON.stringify({
        customerName: 'Notif Retry Check',
        mobileNumber: '9600000002',
        city: 'Chennai',
        serviceType: 'SERVICE_1',
        description: 'Testing failed notification recovery.',
        simulateNotificationFailure: true,
      }),
    },
    true
  );
  assert.equal(failNotifLead.status, 201);
  const notifs = failNotifLead.json.notifications as Array<{ status: string }>;
  assert.ok(notifs.some((n) => n.status === 'FAILED'));

  const retryNotif = await api(
    '/api/test-tools/retry',
    { method: 'POST', body: JSON.stringify({ action: 'notifications' }) },
    true
  );
  assert.equal(retryNotif.status, 200);
  assert.equal((retryNotif.json.notifications as { succeededCount: number }).succeededCount, 1);

  const finalState = await api('/api/test-tools/state', {}, true);
  assert.equal((finalState.json.invariants as { allHealthy: boolean }).allHealthy, true);
  console.log('✓ Step 7: Inactive mandatory protection & failed notification recovery verified');

  // 8. Verify SSE /api/events stream sends initial ready + live lead.allocated event
  const sseAbort = new AbortController();
  const sseRes = await fetch(`${BASE_URL}/api/events`, { signal: sseAbort.signal });
  assert.equal(sseRes.status, 200);
  assert.ok(sseRes.headers.get('content-type')?.includes('text/event-stream'));
  const reader = sseRes.body!.getReader();
  const decoder = new TextDecoder();
  let sseChunk = '';
  const firstRead = await reader.read();
  sseChunk += decoder.decode(firstRead.value);
  assert.ok(sseChunk.includes('event: ready'), 'SSE must emit ready event');

  // Trigger a lead while SSE stream is open
  await api('/api/enquiries', {
    method: 'POST',
    body: JSON.stringify({
      customerName: 'SSE Live Lead',
      mobileNumber: '9500000001',
      city: 'Hyderabad',
      serviceType: 'SERVICE_1',
      description: 'Testing real-time SSE emission.',
    }),
  });

  let sawAllocated = false;
  for (let i = 0; i < 6; i++) {
    const chunk = await Promise.race([
      reader.read(),
      new Promise<ReadableStreamReadResult<Uint8Array>>((_, rej) =>
        setTimeout(() => rej(new Error('SSE read timeout')), 5000)
      ),
    ]);
    if (chunk.value) {
      sseChunk += decoder.decode(chunk.value);
      if (sseChunk.includes('event: lead.allocated')) {
        sawAllocated = true;
        break;
      }
    }
  }
  sseAbort.abort();
  assert.equal(sawAllocated, true, 'SSE stream must receive lead.allocated without page refresh');
  console.log('✓ Step 8: Live SSE /api/events stream emitted lead.allocated in real time');

  // Reset cleanly for live demo
  await api('/api/test-tools/reset', { method: 'POST' }, true);
  console.log('ALL E2E CHECKS PASSED & DB RESET CLEANLY!');
}

main().catch((err) => {
  console.error('E2E Verification failed:', err);
  process.exit(1);
});
