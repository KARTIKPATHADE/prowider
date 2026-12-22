import assert from 'node:assert/strict';
import test from 'node:test';
import { planLeadAllocation, type AllocationProviderState } from '../src/lib/allocation-engine';
import { PROVIDERS_CONFIG, SERVICES_CONFIG } from '../src/lib/constants';
import { signWebhookPayload, verifyWebhookSignature } from '../src/lib/security';
import { normalizeMobileNumber, parseServiceCode } from '../src/lib/validation';

function buildProviders(
  overrides: Record<number, Partial<AllocationProviderState>> = {}
): AllocationProviderState[] {
  return PROVIDERS_CONFIG.map((p) => ({
    id: p.id,
    name: p.name,
    email: p.email,
    isActive: true,
    remainingQuota: 10,
    ...overrides[p.id],
  }));
}

function getRulesForService(serviceCode: 'SERVICE_1' | 'SERVICE_2' | 'SERVICE_3') {
  const svc = SERVICES_CONFIG.find((s) => s.code === serviceCode)!;
  return {
    svc,
    rules: [
      ...svc.mandatoryProviderIds.map((providerId) => ({
        providerId,
        role: 'MANDATORY' as const,
        rotationOrder: 0,
      })),
      ...svc.rotatingProviderIds.map((providerId, idx) => ({
        providerId,
        role: 'ROTATING' as const,
        rotationOrder: idx,
      })),
    ],
  };
}

test('Service 1 assigns Provider 1 + fair rotation across Providers 2, 3, 4', () => {
  const { svc, rules } = getRulesForService('SERVICE_1');
  let cursor = 0;
  const providers = buildProviders();
  const counts = new Map<number, number>();

  for (let i = 0; i < 6; i++) {
    const plan = planLeadAllocation(
      { ...svc, rotationCursor: cursor },
      rules,
      providers
    );
    assert.equal(plan.status, 'ALLOCATED');
    assert.equal(plan.assignments.length, 3);
    assert.equal(plan.assignments[0]?.providerId, 1);
    assert.equal(plan.assignments[0]?.role, 'MANDATORY');

    const ids = new Set(plan.assignments.map((a) => a.providerId));
    assert.equal(ids.size, 3, 'No duplicate provider in a single lead');

    for (const a of plan.assignments) {
      counts.set(a.providerId, (counts.get(a.providerId) ?? 0) + 1);
      const target = providers.find((p) => p.id === a.providerId)!;
      target.remainingQuota -= 1;
    }
    cursor = plan.nextRotationCursor;
  }

  assert.equal(counts.get(1), 6);
  assert.equal(counts.get(2), 4);
  assert.equal(counts.get(3), 4);
  assert.equal(counts.get(4), 4);
});

test('Service 2 assigns Provider 5 + fair rotation across Providers 6, 7, 8', () => {
  const { svc, rules } = getRulesForService('SERVICE_2');
  let cursor = 0;
  const providers = buildProviders();
  const counts = new Map<number, number>();

  for (let i = 0; i < 3; i++) {
    const plan = planLeadAllocation({ ...svc, rotationCursor: cursor }, rules, providers);
    assert.equal(plan.status, 'ALLOCATED');
    assert.equal(plan.assignments[0]?.providerId, 5);
    assert.equal(plan.assignments[0]?.role, 'MANDATORY');
    for (const a of plan.assignments) {
      counts.set(a.providerId, (counts.get(a.providerId) ?? 0) + 1);
    }
    cursor = plan.nextRotationCursor;
  }

  assert.equal(counts.get(5), 3);
  assert.equal(counts.get(6), 2);
  assert.equal(counts.get(7), 2);
  assert.equal(counts.get(8), 2);
});

test('Service 3 assigns Providers 1 & 4 + fair rotation across Providers 2, 3, 5, 6, 7, 8', () => {
  const { svc, rules } = getRulesForService('SERVICE_3');
  let cursor = 0;
  const providers = buildProviders();
  const rotatingHits: number[] = [];

  for (let i = 0; i < 6; i++) {
    const plan = planLeadAllocation({ ...svc, rotationCursor: cursor }, rules, providers);
    assert.equal(plan.status, 'ALLOCATED');
    assert.equal(plan.assignments.length, 3);
    assert.deepEqual(
      plan.assignments.filter((a) => a.role === 'MANDATORY').map((a) => a.providerId),
      [1, 4]
    );
    const rot = plan.assignments.find((a) => a.role === 'ROTATING')!;
    rotatingHits.push(rot.providerId);
    cursor = plan.nextRotationCursor;
  }

  assert.deepEqual(rotatingHits, [2, 3, 5, 6, 7, 8]);
});

test('Marks PENDING_ALLOCATION without partial assignment when mandatory provider is inactive or exhausted', () => {
  const { svc, rules } = getRulesForService('SERVICE_1');

  const inactiveMandatory = planLeadAllocation(
    { ...svc, rotationCursor: 0 },
    rules,
    buildProviders({ 1: { isActive: false } })
  );
  assert.equal(inactiveMandatory.status, 'PENDING_ALLOCATION');
  assert.equal(inactiveMandatory.assignments.length, 0);
  assert.match(inactiveMandatory.pendingReason, /Provider 1.*inactive/i);

  const exhaustedMandatory = planLeadAllocation(
    { ...svc, rotationCursor: 0 },
    rules,
    buildProviders({ 1: { remainingQuota: 0 } })
  );
  assert.equal(exhaustedMandatory.status, 'PENDING_ALLOCATION');
  assert.equal(exhaustedMandatory.assignments.length, 0);
  assert.match(exhaustedMandatory.pendingReason, /Provider 1.*exhausted/i);
});

test('Marks PENDING_ALLOCATION with no partial assignment when fewer than needed rotating providers are eligible', () => {
  const { svc, rules } = getRulesForService('SERVICE_1');
  const plan = planLeadAllocation(
    { ...svc, rotationCursor: 0 },
    rules,
    buildProviders({
      2: { remainingQuota: 0 },
      3: { isActive: false },
    })
  );
  assert.equal(plan.status, 'PENDING_ALLOCATION');
  assert.equal(plan.assignments.length, 0);
  assert.match(plan.pendingReason, /Insufficient eligible rotating providers/i);
});

test('Validation & HMAC webhook signature helpers behave strictly', () => {
  assert.equal(normalizeMobileNumber('+91 999-999-9999'), '9999999999');
  assert.equal(normalizeMobileNumber('9999999999'), '9999999999');
  assert.equal(parseServiceCode('Service 2'), 'SERVICE_2');
  assert.equal(parseServiceCode('SERVICE_3'), 'SERVICE_3');
  assert.equal(parseServiceCode('invalid'), null);

  const secret = 'test-webhook-secret-32-chars-minimum';
  const payload = JSON.stringify({ eventId: 'evt_1', eventType: 'payment.succeeded' });
  const sig = signWebhookPayload(payload, secret);
  assert.equal(verifyWebhookSignature(payload, sig, secret), true);
  assert.equal(verifyWebhookSignature(payload, 'sha256=' + '0'.repeat(64), secret), false);
  assert.equal(verifyWebhookSignature(payload + ' ', sig, secret), false);
});
