'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createRealtimeClient, type SealedLiveQuery } from '@neon/realtime/client';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Paperclip,
  Phone,
  Radio,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { ProviderDashboardCard } from '@/lib/dashboard-service';
import type { LiveProviderSummaryRow } from '@/lib/neon-realtime';

interface DashboardApiPayload {
  ok: boolean;
  latestEventId: number;
  stats: {
    totalLeads: number;
    allocatedLeads: number;
    pendingLeads: number;
    failedNotifications: number;
  };
  services: Array<{
    id: number;
    code: string;
    name: string;
    rotationCursor: number;
    mandatoryProviders: string[];
    rotatingProviders: string[];
  }>;
  providers: ProviderDashboardCard[];
}

export function DashboardClient() {
  const [data, setData] = useState<DashboardApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [providerFilter, setProviderFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const [sseConnected, setSseConnected] = useState(false);
  const [neonRealtimeStatus, setNeonRealtimeStatus] = useState<string>('connecting');
  const [liveBanner, setLiveBanner] = useState<string | null>(null);
  const [highlightedProviders, setHighlightedProviders] = useState<number[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [subscribingProviderId, setSubscribingProviderId] = useState<number | null>(null);
  const [subscriptionNotice, setSubscriptionNotice] = useState<string | null>(null);

  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search query cleanly
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const buildDashboardQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (debouncedSearch) params.set('search', debouncedSearch);
    if (serviceFilter !== 'ALL') params.set('service', serviceFilter);
    if (providerFilter !== 'ALL') params.set('providerId', providerFilter);
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    return `/api/dashboard?${params.toString()}`;
  }, [debouncedSearch, serviceFilter, providerFilter, page, pageSize]);

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) {
        setRefreshing(true);
      }
      try {
        const res = await fetch(buildDashboardQuery(), { cache: 'no-store' });
        if (!res.ok) return;
        const json = (await res.json()) as DashboardApiPayload;
        if (json.ok) {
          setData(json);
          setLastSyncedAt(new Date().toLocaleTimeString());
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [buildDashboardQuery]
  );

  useEffect(() => {
    let active = true;
    async function loadInitial() {
      try {
        const res = await fetch(buildDashboardQuery(), { cache: 'no-store' });
        if (!res.ok || !active) return;
        const json = (await res.json()) as DashboardApiPayload;
        if (json.ok && active) {
          setData(json);
          setLastSyncedAt(new Date().toLocaleTimeString());
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadInitial();
    return () => {
      active = false;
    };
  }, [buildDashboardQuery]);

  // Real-time Server-Sent Events (SSE) subscription for automatic updates without refresh
  useEffect(() => {
    const eventSource = new EventSource('/api/events');

    const handleRealtimeEvent = (rawEvent: MessageEvent) => {
      try {
        const parsed = JSON.parse(rawEvent.data) as {
          summary?: string;
          providerIds?: number[];
        };
        if (parsed.summary) {
          setLiveBanner(parsed.summary);
        }
        if (Array.isArray(parsed.providerIds) && parsed.providerIds.length > 0) {
          setHighlightedProviders(parsed.providerIds);
          if (highlightTimeoutRef.current) {
            clearTimeout(highlightTimeoutRef.current);
          }
          highlightTimeoutRef.current = setTimeout(() => {
            setHighlightedProviders([]);
          }, 3500);
        }
      } catch {
        // Ignore non-JSON heartbeat
      }
      void fetchDashboard(true);
    };

    eventSource.addEventListener('ready', () => {
      setSseConnected(true);
    });
    eventSource.addEventListener('lead.allocated', handleRealtimeEvent);
    eventSource.addEventListener('lead.pending', handleRealtimeEvent);
    eventSource.addEventListener('provider.updated', handleRealtimeEvent);
    eventSource.addEventListener('payment.updated', handleRealtimeEvent);
    eventSource.addEventListener('notification.updated', handleRealtimeEvent);

    eventSource.onopen = () => {
      setSseConnected(true);
    };

    eventSource.onerror = () => {
      setSseConnected(false);
    };

    // Lightweight fallback sync every 12s in case a proxy buffers SSE
    const fallbackTimer = setInterval(() => {
      void fetchDashboard(true);
    }, 12_000);

    return () => {
      eventSource.close();
      clearInterval(fallbackTimer);
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, [fetchDashboard]);

  // Neon Realtime WebSocket live query subscription (auto-updates on committed Postgres changes)
  useEffect(() => {
    let active = true;
    let client: ReturnType<typeof createRealtimeClient> | null = null;
    let unsubscribeFn: (() => void) | null = null;

    async function connectNeonRealtime() {
      try {
        const res = await fetch('/api/realtime/seal', { method: 'POST', cache: 'no-store' });
        if (!res.ok || !active) return;
        const json = (await res.json()) as {
          ok: boolean;
          url?: string;
          sealedProviders?: SealedLiveQuery<LiveProviderSummaryRow>;
        };
        if (!json.ok || !json.url || !json.sealedProviders || !active) return;

        client = createRealtimeClient({ url: json.url });
        const sub = client.subscribe(json.sealedProviders);
        unsubscribeFn = sub.onChange((snapshot) => {
          if (!active) return;
          setNeonRealtimeStatus(snapshot.status);
          if (snapshot.status === 'live') {
            void fetchDashboard(true);
          }
        });
      } catch {
        if (active) setNeonRealtimeStatus('error');
      }
    }

    void connectNeonRealtime();

    return () => {
      active = false;
      if (unsubscribeFn) unsubscribeFn();
      if (client) client.close();
    };
  }, [fetchDashboard]);

  async function handleRequestSubscription(providerId: number) {
    setSubscribingProviderId(providerId);
    setSubscriptionNotice(null);
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId }),
      });
      const json = await res.json();
      if (res.ok) {
        setSubscriptionNotice(
          `Created PENDING payment (${json.payment.gatewayOrderId}) for ${json.payment.providerName}. Note: Quota & subscription stay unchanged until confirmed by a verified payment webhook in /test-tools.`
        );
      } else {
        setSubscriptionNotice(json.error ?? 'Failed to request subscription.');
      }
    } finally {
      setSubscribingProviderId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Provider Testing Dashboard (8 Providers)
          </h1>
          <p className="text-sm text-slate-600">
            Live PostgreSQL view of leads, quotas, rotation cursors, and delivery status. Updates
            automatically via Server-Sent Events without page refresh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              neonRealtimeStatus === 'live'
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${neonRealtimeStatus === 'live' ? 'animate-pulse' : ''}`} />
            Neon Realtime: {neonRealtimeStatus}
          </span>
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              sseConnected
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <Radio className={`h-3.5 w-3.5 ${sseConnected ? 'animate-pulse' : ''}`} />
            {sseConnected ? 'Live SSE Connected' : 'Syncing / Reconnecting...'}
          </span>
          {lastSyncedAt && (
            <span className="text-xs text-slate-500">Synced {lastSyncedAt}</span>
          )}
          <button
            type="button"
            onClick={() => fetchDashboard(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {liveBanner && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-900">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-indigo-600" />
            <span>Live update received: {liveBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setLiveBanner(null)}
            className="text-indigo-700 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {subscriptionNotice && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <span>{subscriptionNotice}</span>
          <div className="flex items-center gap-3">
            <Link href="/test-tools" className="font-semibold text-amber-900 underline">
              Open /test-tools
            </Link>
            <button
              type="button"
              onClick={() => setSubscriptionNotice(null)}
              className="text-amber-700 hover:underline"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {data && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Total Enquiries</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{data.stats.totalLeads}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Allocated (3 Providers Each)</div>
            <div className="mt-1 text-2xl font-bold text-emerald-700">
              {data.stats.allocatedLeads}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Pending Allocation</div>
            <div className="mt-1 text-2xl font-bold text-amber-600">{data.stats.pendingLeads}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-medium text-slate-500">Failed Email Notifications</div>
            <div className="mt-1 text-2xl font-bold text-rose-600">
              {data.stats.failedNotifications}
            </div>
          </div>
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Persisted Rotation Cursors:</span>
          {data.services.map((svc) => (
            <span
              key={svc.id}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono"
            >
              {svc.name}: cursor={svc.rotationCursor} (Mandatory:{' '}
              {svc.mandatoryProviders.join(', ')})
            </span>
          ))}
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs md:grid-cols-12">
        <div className="relative md:col-span-5">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search customer name, mobile, city, or requirement..."
            className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Filter by service"
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="ALL">All Services</option>
            <option value="SERVICE_1">Service 1</option>
            <option value="SERVICE_2">Service 2</option>
            <option value="SERVICE_3">Service 3</option>
          </select>
        </div>

        <div className="md:col-span-3">
          <select
            aria-label="Filter by provider"
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="ALL">All 8 Providers</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
              <option key={id} value={String(id)}>
                Provider {id}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            aria-label="Leads per page"
            value={String(pageSize)}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
          >
            <option value="5">5 leads / page</option>
            <option value="10">10 leads / page</option>
            <option value="20">20 leads / page</option>
          </select>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading 8 providers from PostgreSQL...
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {data?.providers.map((provider) => {
            const isHighlighted = highlightedProviders.includes(provider.id);
            const quotaPct =
              provider.monthlyQuota > 0
                ? Math.round((provider.remainingQuota / provider.monthlyQuota) * 100)
                : 0;

            return (
              <section
                key={provider.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition-all duration-300 ${
                  isHighlighted
                    ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold text-slate-900">{provider.name}</h2>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            provider.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {provider.isActive ? (
                            <UserCheck className="h-3 w-3" />
                          ) : (
                            <UserX className="h-3 w-3" />
                          )}
                          {provider.isActive ? 'Active' : 'Inactive'}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                          Sub: {provider.subscriptionStatus}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {provider.servicesOffered.map((svc) => (
                          <span
                            key={svc.code}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              svc.role === 'MANDATORY'
                                ? 'bg-indigo-50 text-indigo-700'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {svc.name} ({svc.role === 'MANDATORY' ? 'Mandatory' : 'Rotating'})
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRequestSubscription(provider.id)}
                      disabled={subscribingProviderId === provider.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    >
                      {subscribingProviderId === provider.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CreditCard className="h-3.5 w-3.5" />
                      )}
                      Request Subscription
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-3 rounded-xl bg-slate-50 p-3 text-center">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">Monthly Quota</div>
                      <div className="text-lg font-bold text-slate-900">
                        {provider.monthlyQuota}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">
                        Total Leads Received
                      </div>
                      <div className="text-lg font-bold text-indigo-700">
                        {provider.totalLeadsReceived}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">Remaining Quota</div>
                      <div
                        className={`text-lg font-bold ${
                          provider.remainingQuota === 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {provider.remainingQuota}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Cycle usage: {provider.cycleLeadsReceived} / {provider.monthlyQuota}</span>
                      <span>{quotaPct}% remaining</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          provider.remainingQuota === 0
                            ? 'bg-rose-500'
                            : provider.remainingQuota <= 3
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ width: `${quotaPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <span>
                        Received Leads ({provider.pagination.totalMatchingLeads} matching)
                      </span>
                      <span className="font-normal text-slate-500">
                        Page {provider.pagination.page} of {provider.pagination.totalPages}
                      </span>
                    </div>

                    {provider.leads.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-500">
                        No received leads match the current filters.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {provider.leads.map((lead) => (
                          <div
                            key={lead.assignmentId}
                            className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900">
                                  {lead.customerName}
                                </span>
                                <span className="rounded bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                                  {lead.serviceName}
                                </span>
                                <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                                  {lead.assignmentType}
                                </span>
                              </div>
                              <span
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold ${
                                  lead.notificationStatus === 'SENT'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : lead.notificationStatus === 'FAILED'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {lead.notificationStatus === 'FAILED' ? (
                                  <AlertTriangle className="h-3 w-3" />
                                ) : (
                                  <Mail className="h-3 w-3" />
                                )}
                                Email: {lead.notificationStatus}
                              </span>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-4 text-slate-600">
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Phone className="h-3 w-3 text-slate-400" />
                                {lead.mobileNumber}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3 w-3 text-slate-400" />
                                {lead.city}
                              </span>
                              <span className="text-slate-500">
                                Received: {new Date(lead.assignedAt).toLocaleString()}
                              </span>
                            </div>

                            <p className="mt-1.5 text-slate-700">{lead.description}</p>
                            {lead.attachmentKey && (
                              <a
                                href={`/api/storage/attachments?key=${encodeURIComponent(lead.attachmentKey)}&download=1`}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline"
                              >
                                <Paperclip className="h-3 w-3" />
                                Download Brief ({lead.attachmentKey.split('/').pop()})
                              </a>
                            )}
                            {lead.notificationError && (
                              <p className="mt-1 text-[11px] text-rose-600">
                                Delivery error: {lead.notificationError}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <div className="text-xs text-slate-600">
            Global pagination across provider lead lists &middot; Page {page}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <button
              type="button"
              disabled={
                !data.providers.some((p) => page < p.pagination.totalPages)
              }
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
