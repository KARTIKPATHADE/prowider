import assert from 'node:assert/strict';
import { config } from 'dotenv';

config({ path: '.env.local' });
config();

const BASE_URL = process.env.VERIFY_BASE_URL ?? 'http://127.0.0.1:3100';

async function main() {
  console.log(`=== Testing all 5 wired Neon services against ${BASE_URL} ===`);

  // 1. Unified 5-service verify endpoint (Postgres, Functions, Object Storage, Realtime WS, AI Gateway)
  const verifyRes = await fetch(`${BASE_URL}/api/neon/verify`, { method: 'POST' });
  assert.equal(verifyRes.status, 200, `Expected 200 from /api/neon/verify, got ${verifyRes.status}`);
  const verifyJson = await verifyRes.json();
  console.log('1) /api/neon/verify output:\n' + JSON.stringify(verifyJson, null, 2));

  assert.equal(verifyJson.checks.postgres.ok, true, 'Postgres check must pass');
  assert.equal(verifyJson.checks.postgres.database, 'neondb');
  assert.equal(verifyJson.checks.postgres.providers, 8);
  assert.equal(verifyJson.checks.functions.ok, true, 'Neon Function check must pass');
  assert.equal(verifyJson.checks.functions.data.schemaReady, true);
  assert.equal(verifyJson.checks.objectStorage.ok, true, 'Object Storage check must pass');
  assert.equal(verifyJson.checks.objectStorage.presignedMatched, true);
  assert.equal(verifyJson.checks.realtime.ok, true, 'Neon Realtime WebSocket live check must pass');
  assert.ok(verifyJson.checks.realtime.rowCount >= 8);

  // 2. End-to-end Object Storage attachment + Lead persistence + Presigned URL + Download + Cleanup
  const fileContent = `Prowider requirement spec uploaded at ${new Date().toISOString()}`;
  const form = new FormData();
  form.append('file', new Blob([fileContent], { type: 'text/plain' }), 'brief.txt');

  const uploadRes = await fetch(`${BASE_URL}/api/storage/attachments`, {
    method: 'POST',
    body: form,
  });
  assert.equal(uploadRes.status, 201, 'Attachment upload must return 201');
  const uploadJson = await uploadRes.json();
  assert.ok(uploadJson.key, 'Upload must return object key');
  assert.ok(uploadJson.presignedUrl, 'Upload must return presigned URL');

  // Verify presigned URL works directly
  const presignedFetch = await fetch(uploadJson.presignedUrl);
  assert.equal(presignedFetch.status, 200);
  assert.equal(await presignedFetch.text(), fileContent);

  // Attach uploaded object key to a real customer enquiry in Postgres
  const mobile = `94${String(Date.now() % 100_000_000).padStart(8, '0')}`;
  const leadRes = await fetch(`${BASE_URL}/api/enquiries`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      customerName: 'Neon Integration Tester',
      mobileNumber: mobile,
      city: 'Bengaluru',
      serviceType: 'SERVICE_1',
      description: 'End-to-end test attaching requirement document from Neon Object Storage.',
      attachmentKey: uploadJson.key,
    }),
  });
  assert.equal(leadRes.status, 201);
  const leadJson = await leadRes.json();
  assert.equal(leadJson.lead.attachmentKey, uploadJson.key);
  assert.equal(leadJson.assignedProviders.length, 3);

  // Verify download endpoint serves exact bytes
  const dlRes = await fetch(
    `${BASE_URL}/api/storage/attachments?key=${encodeURIComponent(uploadJson.key)}&download=1`
  );
  assert.equal(dlRes.status, 200);
  assert.equal(await dlRes.text(), fileContent);

  // Clean up attachment object
  const delRes = await fetch(
    `${BASE_URL}/api/storage/attachments?key=${encodeURIComponent(uploadJson.key)}`,
    { method: 'DELETE' }
  );
  assert.equal(delRes.status, 200);
  console.log('2) End-to-end Storage upload + Lead attachmentKey + presigned URL + cleanup: PASS');

  // 3. Seal Realtime queries endpoint
  const sealRes = await fetch(`${BASE_URL}/api/realtime/seal`, { method: 'POST' });
  assert.equal(sealRes.status, 200);
  const sealJson = await sealRes.json();
  assert.equal(sealJson.ok, true);
  assert.ok(sealJson.sealedProviders.queryFingerprint);
  assert.ok(sealJson.sealedLeads.queryFingerprint);
  console.log(
    `3) /api/realtime/seal: PASS (providers=${sealJson.sealedProviders.queryFingerprint}, leads=${sealJson.sealedLeads.queryFingerprint})`
  );

  // 4. AI Gateway live /v1/models discovery & triage behavior
  const aiModelsRes = await fetch(`${BASE_URL}/api/ai/triage`);
  assert.equal(aiModelsRes.status, 200);
  const aiModelsJson = await aiModelsRes.json();
  assert.equal(aiModelsJson.ok, true);
  assert.ok(aiModelsJson.totalCount > 0, 'AI Gateway catalog must return models');

  const triageRes = await fetch(`${BASE_URL}/api/ai/triage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      city: 'Pune',
      description: 'Need home shifting and packing assistance.',
    }),
  });
  const triageJson = await triageRes.json();
  console.log(
    `4) AI Gateway /api/ai/triage (${triageRes.status}): ${JSON.stringify(triageJson)}`
  );
  assert.ok(
    triageRes.status === 200 || triageRes.status === 403,
    `Expected 200 (credits loaded) or 403 (paid_plan_required), got ${triageRes.status}`
  );
}

main().catch((err) => {
  console.error('Neon 5-service verification failed:', err);
  process.exit(1);
});
