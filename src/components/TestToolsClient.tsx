'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Database,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MailWarning,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import type { ServiceCode } from '@/lib/constants';

interface TestToolsState {
  providers: Array<{
    id: number;
    code: string;
    name: string;
    email: string;
    isActive: boolean;
    subscriptionStatus: string;
    monthlyQuota: number;
    remainingQuota: number;
    cycleLeadsReceived: number;
    totalLeadsReceived: number;
    servicesOffered: string[];
  }>;
  services: Array<{
    id: number;
    code: string;
    name: string;
    rotationCursor: number;
    requiredProviders: number;
  }>;
  pendingLeads: Array<{
    id: string;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceCode: string;
    serviceName: string;
    pendingReason: string | null;
    createdAt: string;
  }>;
  failedNotifications: Array<{
    id: string;
    leadId: string;
    providerId: number;
    providerName: string;
    customerName: string;
    serviceName: string;
    recipientEmail: string;
    attemptCount: number;
    lastError: string | null;
    createdAt: string;
  }>;
  recentPayments: Array<{
    id: string;
    providerId: number;
    providerName: string;
    gatewayOrderId: string;
    amountInr: number;
    status: string;
    lastEventId: string | null;
    failureReason: string | null;
    paidAt: string | null;
    createdAt: string;
  }>;
  recentEvents: Array<{
    id: string;
    eventId: string | null;
    providerId: number | null;
    providerName: string | null;
    eventType: string;
    signatureValid: boolean;
    processingResult: string;
    createdAt: string;
  }>;
  invariants: {
    duplicateMobileServiceCount: number;
    duplicateLeadProviderCount: number;
    quotaViolationsCount: number;
    partialAllocationsCount: number;
    pendingWithAssignmentsCount: number;
    missingNotificationsCount: number;
    allHealthy: boolean;
  };
}

interface OperationResult {
  title: string;
  ok: boolean;
  durationMs: number;
  summary: string;
  details: unknown;
  timestamp: string;
}

function randomMobile(seedOffset: number): string {
  const base = String(Date.now() % 10_000_000).padStart(7, '0');
  const suffix = String(seedOffset % 100).padStart(2, '0');
  return `9${base}${suffix}`;
}

async function runTimedOperation(
  title: string,
  fn: () => Promise<{ ok: boolean; summary: string; details: unknown }>,
  onComplete: () => Promise<void>
): Promise<OperationResult> {
  const started = Date.now();
  try {
    const outcome = await fn();
    await onComplete();
    return {
      title,
      ok: outcome.ok,
      durationMs: Math.max(1, Date.now() - started),
      summary: outcome.summary,
      details: outcome.details,
      timestamp: new Date().toLocaleTimeString(),
    };
  } catch (err) {
    return {
      title,
      ok: false,
      durationMs: Math.max(1, Date.now() - started),
      summary: err instanceof Error ? err.message : 'Operation failed unexpectedly',
      details: { error: String(err) },
      timestamp: new Date().toLocaleTimeString(),
    };
  }
}

export function TestToolsClient() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [state, setState] = useState<TestToolsState | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState<ServiceCode | 'MIXED'>('SERVICE_1');
  const [simulateNotifFailure, setSimulateNotifFailure] = useState(false);
  const [selectedProviderId, setSelectedProviderId] = useState(1);
  const [lastOperation, setLastOperation] = useState<OperationResult | null>(null);

  const fetchState = useCallback(async () => {
    const res = await fetch('/api/test-tools/state', { cache: 'no-store' });
    if (res.status === 401) {
      setAuthenticated(false);
      setState(null);
      return;
    }
    if (res.ok) {
      const json = (await res.json()) as { ok: true } & TestToolsState;
      setState(json);
    }
  }, []);

  useEffect(() => {
    async function checkAuth() {
      try {
        const res = await fetch('/api/test-tools/auth', { cache: 'no-store' });
        const json = await res.json();
        setAuthenticated(Boolean(json.authenticated));
        if (json.authenticated) {
          await fetchState();
        }
      } finally {
        setAuthChecked(true);
      }
    }
    void checkAuth();
  }, [fetchState]);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/test-tools/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessKey: accessKeyInput }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error ?? 'Authentication failed.');
        return;
      }
      setAuthenticated(true);
      setAccessKeyInput('');
      await fetchState();
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSignOut() {
    await fetch('/api/test-tools/auth', { method: 'DELETE' });
    setAuthenticated(false);
    setState(null);
    setLastOperation(null);
  }

  async function runOperation(
    actionKey: string,
    title: string,
    fn: () => Promise<{ ok: boolean; summary: string; details: unknown }>
  ) {
    setBusyAction(actionKey);
    try {
      const res = await runTimedOperation(title, fn, fetchState);
      setLastOperation(res);
    } finally {
      setBusyAction(null);
    }
  }

  function pickServiceForIndex(idx: number): ServiceCode {
    if (selectedService !== 'MIXED') return selectedService;
    const cycle: ServiceCode[] = ['SERVICE_1', 'SERVICE_2', 'SERVICE_3'];
    return cycle[idx % cycle.length]!;
  }

  async function handleGenerateLeads(count: 1 | 10 | 20) {
    await runOperation(`leads-${count}`, `Generate ${count} Concurrent Lead(s)`, async () => {
      const cities = ['Mumbai', 'Pune', 'Bengaluru', 'Delhi', 'Hyderabad', 'Chennai'];
      const runBatchSeed = Math.floor(Math.random() * 1000);

      const requests = Array.from({ length: count }, (_, idx) => {
        const svc = pickServiceForIndex(idx);
        const mobile = randomMobile(runBatchSeed * 30 + idx);
        return fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: `Test Customer ${runBatchSeed}-${idx + 1}`,
            mobileNumber: mobile,
            city: cities[idx % cities.length],
            serviceType: svc,
            description: `Automated ${count}-request concurrency test #${idx + 1} for ${svc}.`,
            simulateNotificationFailure: simulateNotifFailure && idx === 0,
          }),
        }).then(async (res) => ({
          status: res.status,
          body: await res.json(),
        }));
      });

      const responses = await Promise.all(requests);
      const created = responses.filter((r) => r.status === 201);
      const allocated = created.filter((r) => r.body.lead?.status === 'ALLOCATED');
      const pending = created.filter((r) => r.body.lead?.status === 'PENDING_ALLOCATION');
      const conflicts = responses.filter((r) => r.status === 409);
      const serverErrors = responses.filter((r) => r.status >= 500);

      return {
        ok: serverErrors.length === 0,
        summary: `Sent ${count} concurrent POST /api/enquiries -> ${allocated.length} allocated, ${pending.length} pending allocation, ${conflicts.length} duplicate conflicts, ${serverErrors.length} server errors.`,
        details: {
          sent: count,
          allocatedCount: allocated.length,
          pendingAllocationCount: pending.length,
          duplicateConflicts: conflicts.length,
          serverErrors: serverErrors.length,
          sampleResponses: responses.slice(0, 5),
        },
      };
    });
  }

  async function handleDuplicateRuleTest() {
    await runOperation('dup-test', 'Duplicate Enquiry & Cross-Service Test', async () => {
      const mobile = randomMobile(Math.floor(Math.random() * 900));
      const payload1 = {
        customerName: 'Duplicate Rule Tester',
        mobileNumber: mobile,
        city: 'Pune',
        serviceType: 'SERVICE_1',
        description: 'Testing simultaneous duplicate enquiry protection on Service 1.',
      };

      const [r1, r2] = await Promise.all([
        fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload1),
        }).then(async (res) => ({ status: res.status, body: await res.json() })),
        fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload1),
        }).then(async (res) => ({ status: res.status, body: await res.json() })),
      ]);

      const r3 = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload1,
          serviceType: 'SERVICE_2',
          description: 'Same mobile submitting for Service 2 must succeed.',
        }),
      }).then(async (res) => ({ status: res.status, body: await res.json() }));

      const sameSvcStatuses = [r1.status, r2.status].sort();
      const passed = sameSvcStatuses[0] === 201 && sameSvcStatuses[1] === 409 && r3.status === 201;

      return {
        ok: passed,
        summary: passed
          ? `PASS: Mobile ${mobile} -> Service 1 simultaneous pair produced [201, 409], and Service 2 with same mobile succeeded [201].`
          : `Unexpected statuses: same-service [${sameSvcStatuses.join(', ')}], cross-service [${r3.status}]`,
        details: { mobile, service1AttemptA: r1, service1AttemptB: r2, service2Attempt: r3 },
      };
    });
  }

  async function handleCreatePendingSubscription() {
    await runOperation('sub-pending', `Create Pending Subscription (Provider ${selectedProviderId})`, async () => {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: selectedProviderId }),
      });
      const json = await res.json();
      return {
        ok: res.ok && json.payment?.status === 'PENDING',
        summary: `${json.message} Order: ${json.payment?.gatewayOrderId ?? 'n/a'}`,
        details: json,
      };
    });
  }

  async function handleSimulateWebhook(
    mode: 'success' | 'failed' | 'duplicate' | 'invalid_signature'
  ) {
    const labelMap = {
      success: 'Simulate Successful Payment Webhook',
      failed: 'Simulate Failed Payment Webhook',
      duplicate: 'Trigger Duplicate Webhook Event',
      invalid_signature: 'Test Invalid Webhook Signature',
    };

    await runOperation(`wh-${mode}`, labelMap[mode], async () => {
      const res = await fetch('/api/test-tools/simulate-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, providerId: selectedProviderId }),
      });
      const json = await res.json();
      const simStatus = json.simulatedHttpStatus;
      const expectedRejection =
        (mode === 'duplicate' && simStatus === 409) ||
        (mode === 'invalid_signature' && simStatus === 401);
      const ok = res.ok && (mode === 'success' || mode === 'failed' ? simStatus === 200 : expectedRejection);

      return {
        ok,
        summary: `Webhook HTTP ${simStatus ?? res.status}: ${json.webhookResponse?.message ?? json.error ?? 'Completed'}`,
        details: json,
      };
    });
  }

  async function handleToggleProviderActive(providerId: number, currentActive: boolean) {
    await runOperation(`toggle-${providerId}`, `Toggle Provider ${providerId} Active State`, async () => {
      const res = await fetch(`/api/test-tools/providers/${providerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !currentActive }),
      });
      const json = await res.json();
      return {
        ok: res.ok,
        summary: res.ok
          ? `Provider ${providerId} is now ${json.provider.isActive ? 'ACTIVE' : 'INACTIVE'}.`
          : json.error,
        details: json,
      };
    });
  }

  async function handleRetry(action: 'allocations' | 'notifications' | 'all') {
    await runOperation(`retry-${action}`, `Retry (${action})`, async () => {
      const res = await fetch('/api/test-tools/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      const parts: string[] = [];
      if (json.allocations) {
        parts.push(
          `Allocations: ${json.allocations.allocatedCount} allocated, ${json.allocations.stillPendingCount} still pending`
        );
      }
      if (json.notifications) {
        parts.push(`Notifications: ${json.notifications.succeededCount} delivered`);
      }
      return {
        ok: res.ok,
        summary: parts.join(' | ') || 'Retry completed',
        details: json,
      };
    });
  }

  async function handleResetEnvironment() {
    await runOperation('reset', 'Reset Test Environment', async () => {
      const res = await fetch('/api/test-tools/reset', { method: 'POST' });
      const json = await res.json();
      return {
        ok: res.ok,
        summary: json.message ?? 'Environment reset.',
        details: json,
      };
    });
  }

  async function handleVerifyNeonStack() {
    await runOperation('neon-verify', 'Verify Neon Free Stack & Triage', async () => {
      const res = await fetch('/api/neon/verify', { method: 'POST' });
      const json = await res.json();
      const checks = json.checks ?? {};
      const keys = ['postgres', 'functions', 'objectStorage', 'realtime', 'triage'];
      const passedCount = keys.filter((k) => checks[k]?.ok).length;
      return {
        ok: res.ok && passedCount === keys.length,
        summary: `Stack Check: ${passedCount}/${keys.length} checks passed (${Object.entries(
          checks
        )
          .map(([k, v]) => `${k}:${(v as { ok?: boolean })?.ok ? 'OK' : 'FAIL'}`)
          .join(', ')})`,
        details: json,
      };
    });
  }

  if (!authChecked) {
    return (
      <div className="mx-auto flex max-w-4xl items-center justify-center px-4 py-16 text-sm text-cyan-700 dark:text-cyan-200/80">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Verifying session...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
        <div className="glass-panel space-y-5 p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-amber-700 dark:border-amber-400/30 dark:text-amber-300">
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                Protected Testing Console
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Restricted to authorized evaluators &amp; admins
              </p>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Testing actions—such as webhook signature simulation, subscription activation, quota
            resets, and provider toggles—are server-protected so ordinary visitors cannot activate
            subscriptions or bypass payment verification.
          </p>

          {authError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-50/90 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="accessKey"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Evaluator Access Key
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-cyan-600/75 dark:text-cyan-400/70" />
                <input
                  id="accessKey"
                  type="password"
                  required
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder="Enter TEST_TOOLS_SECRET"
                  className="ui-field py-2 pr-3 pl-9 font-mono"
                />
              </div>
            </div>

            <button type="submit" disabled={authLoading} className="btn-aurora w-full px-4 py-2.5 text-sm">
              {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Unlock Testing Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="title-gradient text-2xl">
            Testing &amp; Reliability Panel
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Automated concurrency tests, signed webhook simulations, quota monitoring, and error
            recovery without Postman or external scripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleVerifyNeonStack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-600/35 bg-cyan-500/12 px-3 py-1.5 text-xs font-semibold text-cyan-800 hover:bg-cyan-500/20 disabled:opacity-50 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200 dark:hover:bg-cyan-500/25"
          >
            <Zap className="h-3.5 w-3.5" />
            Verify Neon Stack
          </button>
          <button
            type="button"
            onClick={() => fetchState()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh State
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleResetEnvironment}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/12 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-500/20 disabled:opacity-50 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Reset Test DB
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            Lock Console
          </button>
        </div>
      </div>

      {state && (
        <section className="glass-panel p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Database className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              Live PostgreSQL Integrity Invariants
            </div>
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                state.invariants.allHealthy
                  ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-800 dark:border-emerald-400/30 dark:text-emerald-300'
                  : 'border border-rose-500/30 bg-rose-500/15 text-rose-800 dark:border-rose-400/30 dark:text-rose-300'
              }`}
            >
              {state.invariants.allHealthy ? 'ALL INVARIANTS PASS' : 'INVARIANT VIOLATION DETECTED'}
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ['Dup Mobile+Service', state.invariants.duplicateMobileServiceCount],
              ['Dup Lead+Provider', state.invariants.duplicateLeadProviderCount],
              ['Quota Violations', state.invariants.quotaViolationsCount],
              ['Partial Allocations', state.invariants.partialAllocationsCount],
              ['Pending w/ Assign', state.invariants.pendingWithAssignmentsCount],
              ['Missing Notif Logs', state.invariants.missingNotificationsCount],
            ].map(([label, count]) => (
              <div
                key={String(label)}
                className="glass-inner flex items-center justify-between px-3 py-2 text-xs"
              >
                <span className="text-slate-600 dark:text-slate-300">{label}</span>
                <span
                  className={`font-mono font-bold ${
                    count === 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {String(count)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {lastOperation && (
        <section
          className={`rounded-2xl border p-4 backdrop-blur-xl ${
            lastOperation.ok
              ? 'border-emerald-500/35 bg-emerald-50/85 dark:border-emerald-400/35 dark:bg-emerald-500/10'
              : 'border-amber-500/35 bg-amber-50/85 dark:border-amber-400/35 dark:bg-amber-500/10'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              {lastOperation.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-300" />
              )}
              <span>{lastOperation.title}</span>
            </div>
            <span className="font-mono text-xs text-slate-600 dark:text-slate-300">
              {lastOperation.durationMs}ms &middot; {lastOperation.timestamp}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
            {lastOperation.summary}
          </p>
          <pre className="mt-3 max-h-56 overflow-auto rounded-xl border border-slate-300/60 bg-slate-900 p-3 font-mono text-[11px] text-cyan-100 dark:border-white/10 dark:bg-slate-950/90">
            {JSON.stringify(lastOperation.details, null, 2)}
          </pre>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass-panel space-y-4 p-5">
          <div className="flex items-center gap-2">
            <Zap className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. Lead &amp; Simultaneous Concurrency Tests
            </h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="testService"
                className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Target Service
              </label>
              <select
                id="testService"
                value={selectedService}
                onChange={(e) => setSelectedService(e.target.value as ServiceCode | 'MIXED')}
                className="ui-field px-3 py-2"
              >
                <option value="SERVICE_1">Service 1 (P1 + rotate P2,3,4)</option>
                <option value="SERVICE_2">Service 2 (P5 + rotate P6,7,8)</option>
                <option value="SERVICE_3">Service 3 (P1,4 + rotate P2,3,5,6,7,8)</option>
                <option value="MIXED">Mixed Services (1, 2, 3)</option>
              </select>
            </div>

            <div className="flex items-end">
              <label className="glass-inner flex cursor-pointer items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={simulateNotifFailure}
                  onChange={(e) => setSimulateNotifFailure(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-cyan-600 dark:border-white/25 dark:bg-slate-900 dark:text-cyan-400"
                />
                Simulate Email Failure on Lead #1
              </label>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleGenerateLeads(1)}
              className="btn-aurora px-4 py-2.5 text-xs"
            >
              {busyAction === 'leads-1' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              Generate 1 Test Lead
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleGenerateLeads(10)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 dark:bg-violet-500 dark:hover:bg-violet-400"
            >
              {busyAction === 'leads-10' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              Generate 10 Leads Simultaneously
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleGenerateLeads(20)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {busyAction === 'leads-20' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              Generate 20 Leads Simultaneously
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleDuplicateRuleTest}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-white disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
            >
              {busyAction === 'dup-test' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
              Test Duplicate &amp; Cross-Service Rule
            </button>
          </div>
        </section>

        <section className="glass-panel space-y-4 p-5">
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Subscription &amp; Payment Webhook Simulations
            </h2>
          </div>

          <div>
            <label
              htmlFor="webhookProvider"
              className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Target Provider
            </label>
            <select
              id="webhookProvider"
              value={String(selectedProviderId)}
              onChange={(e) => setSelectedProviderId(Number(e.target.value))}
              className="ui-field px-3 py-2"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
                <option key={id} value={String(id)}>
                  Provider {id}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleCreatePendingSubscription}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white/80 px-3 py-2.5 text-xs font-semibold text-slate-800 hover:bg-white disabled:opacity-50 sm:col-span-2 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
            >
              <CreditCard className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              Step A: Create Pending Subscription (POST /api/subscribe)
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleSimulateWebhook('success')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <CheckCircle2 className="h-4 w-4" />
              Simulate Successful Payment
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleSimulateWebhook('failed')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 dark:bg-rose-500 dark:hover:bg-rose-400"
            >
              <AlertTriangle className="h-4 w-4" />
              Simulate Failed Payment
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleSimulateWebhook('duplicate')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3 py-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-500/20 disabled:opacity-50 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
            >
              <RotateCcw className="h-4 w-4" />
              Trigger Duplicate Webhook Event
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleSimulateWebhook('invalid_signature')}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2.5 text-xs font-semibold text-rose-800 hover:bg-rose-500/20 disabled:opacity-50 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
            >
              <ShieldAlert className="h-4 w-4" />
              Test Invalid Webhook Signature
            </button>
          </div>
        </section>
      </div>

      {state && (
        <section className="glass-panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              3. Provider Quotas &amp; Active Controls
            </h2>
            <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
              {state.services.map((s) => (
                <span key={s.id} className="glass-inner px-2 py-0.5 font-mono text-cyan-800 dark:text-cyan-200">
                  {s.name} cursor={s.rotationCursor}
                </span>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Provider</th>
                  <th className="py-2 pr-3 font-semibold">Services &amp; Roles</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Subscription</th>
                  <th className="py-2 pr-3 font-semibold">Monthly Quota</th>
                  <th className="py-2 pr-3 font-semibold">Remaining</th>
                  <th className="py-2 pr-3 font-semibold">Total Leads</th>
                  <th className="py-2 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/10">
                {state.providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-white">{p.name}</td>
                    <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {p.servicesOffered.join(', ')}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          p.isActive
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
                        }`}
                      >
                        {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700 dark:text-slate-200">
                      {p.subscriptionStatus}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700 dark:text-slate-200">
                      {p.monthlyQuota}
                    </td>
                    <td
                      className={`py-2.5 pr-3 font-mono font-bold ${
                        p.remainingQuota === 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {p.remainingQuota}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-cyan-700 dark:text-cyan-300">
                      {p.totalLeadsReceived}
                    </td>
                    <td className="py-2.5">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleToggleProviderActive(p.id, p.isActive)}
                        className="rounded-lg border border-slate-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
                      >
                        {p.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {state && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="glass-panel space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                4. Pending Lead Allocations ({state.pendingLeads.length})
              </h2>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleRetry('allocations')}
                className="btn-aurora rounded-lg px-3 py-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Pending Allocations
              </button>
            </div>

            {state.pendingLeads.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                No pending lead allocations. Exhaust a mandatory provider&apos;s quota or deactivate
                them, then submit a lead to test pending allocation capture.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {state.pendingLeads.map((lead) => (
                  <div
                    key={lead.id}
                    className="rounded-xl border border-amber-500/35 bg-amber-50/85 p-3 text-xs dark:border-amber-400/35 dark:bg-amber-500/10"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span>
                        {lead.customerName} ({lead.serviceName})
                      </span>
                      <span className="font-mono text-amber-800 dark:text-amber-200">{lead.mobileNumber}</span>
                    </div>
                    <p className="mt-1 text-amber-900 dark:text-amber-200">{lead.pendingReason}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="glass-panel space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MailWarning className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  5. Failed Notifications Recovery ({state.failedNotifications.length})
                </h2>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleRetry('notifications')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Failed Notifications
              </button>
            </div>

            {state.failedNotifications.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500 dark:border-white/15 dark:text-slate-400">
                No failed email notifications. Enable &ldquo;Simulate Email Failure on Lead
                #1&rdquo; above and generate a lead to test recovery without duplicate lead
                assignments.
              </p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {state.failedNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className="rounded-xl border border-rose-500/35 bg-rose-50/85 p-3 text-xs dark:border-rose-400/35 dark:bg-rose-500/10"
                  >
                    <div className="flex items-center justify-between font-semibold text-slate-900 dark:text-white">
                      <span>
                        {notif.providerName} &larr; {notif.customerName} ({notif.serviceName})
                      </span>
                      <span className="font-mono text-rose-700 dark:text-rose-300">
                        Attempts: {notif.attemptCount}
                      </span>
                    </div>
                    <p className="mt-1 text-rose-800 dark:text-rose-200">{notif.lastError}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {state && (
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="glass-panel space-y-3 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              6. Subscription Payments ({state.recentPayments.length})
            </h2>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                    <th className="py-1.5 pr-2">Order</th>
                    <th className="py-1.5 pr-2">Provider</th>
                    <th className="py-1.5 pr-2">Status</th>
                    <th className="py-1.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {state.recentPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-2 font-mono text-cyan-700 dark:text-cyan-200">
                        {p.gatewayOrderId}
                      </td>
                      <td className="py-2 pr-2 text-slate-800 dark:text-slate-200">{p.providerName}</td>
                      <td className="py-2 pr-2">
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            p.status === 'SUCCEEDED'
                              ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                              : p.status === 'FAILED'
                                ? 'bg-rose-500/15 text-rose-800 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-2 text-slate-600 dark:text-slate-300">
                        {p.failureReason ?? (p.lastEventId ? `Event: ${p.lastEventId}` : 'Awaiting webhook')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="glass-panel space-y-3 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              7. Webhook Event Audit Log ({state.recentEvents.length})
            </h2>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-white/10 dark:text-slate-400">
                    <th className="py-1.5 pr-2">Event ID</th>
                    <th className="py-1.5 pr-2">Type</th>
                    <th className="py-1.5 pr-2">Sig</th>
                    <th className="py-1.5">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {state.recentEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-2 pr-2 font-mono text-cyan-700 dark:text-cyan-200">
                        {ev.eventId ?? '(rejected)'}
                      </td>
                      <td className="py-2 pr-2 text-slate-800 dark:text-slate-200">{ev.eventType}</td>
                      <td className="py-2 pr-2">
                        <span
                          className={`font-semibold ${
                            ev.signatureValid
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {ev.signatureValid ? 'VALID' : 'INVALID'}
                        </span>
                      </td>
                      <td className="py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {ev.processingResult}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
