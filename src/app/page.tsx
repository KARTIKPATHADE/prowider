import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Database,
  FlaskConical,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { SERVICES_CONFIG } from '@/lib/constants';

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
              <Database className="h-3.5 w-3.5" />
              PostgreSQL + Prisma Transactional Lead Engine
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Prowider — Lead Generation &amp; Automatic Distribution
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              Submit customer enquiries without provider selection, distribute each lead atomically
              to exactly three eligible providers with persistent rotation and monthly quotas,
              stream updates in real time via SSE, and verify concurrency &amp; payment webhooks.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/request-service"
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <ClipboardList className="h-4 w-4" />
              Customer Enquiry Form
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Activity className="h-4 w-4" />
              8-Provider Dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 transition hover:bg-amber-100"
            >
              <FlaskConical className="h-4 w-4" />
              Protected Test Tools
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {SERVICES_CONFIG.map((service) => (
          <div
            key={service.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {service.code}
                </span>
                <span className="text-xs font-medium text-emerald-700">
                  Assigns {service.requiredProviders} Providers
                </span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900">{service.name}</h2>
              <p className="text-sm text-slate-600">{service.description}</p>
            </div>
            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div>
                <span className="font-semibold text-slate-800">Mandatory:</span>{' '}
                {service.mandatoryProviderIds.map((id) => `Provider ${id}`).join(', ')}
              </div>
              <div>
                <span className="font-semibold text-slate-800">Rotating Pool:</span>{' '}
                {service.rotatingProviderIds.map((id) => `Provider ${id}`).join(', ')}
              </div>
            </div>
          </div>
        ))}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: Database,
            title: 'ACID Transactions & Locks',
            desc: 'Row-level SELECT ... FOR UPDATE locking in canonical order prevents race conditions, deadlocks, and quota overflow under 20+ concurrent requests.',
          },
          {
            icon: CheckCircle2,
            title: 'Strict DB Constraints',
            desc: 'Unique (mobileNumber, serviceId), unique (leadId, providerId), unique webhook eventId, and CHECK (remainingQuota >= 0) constraints.',
          },
          {
            icon: ShieldCheck,
            title: 'HMAC-SHA256 Webhooks',
            desc: 'Subscriptions remain pending until verified webhook confirmation arrives. Replayed or unsigned callbacks are rejected and logged.',
          },
          {
            icon: RefreshCw,
            title: 'SSE & Error Recovery',
            desc: 'Database-backed Server-Sent Events push live updates without refresh, while failed emails and pending leads can be safely retried.',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <Icon className="mb-3 h-5 w-5 text-indigo-600" />
              <h3 className="text-sm font-semibold text-slate-900">{card.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{card.desc}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
