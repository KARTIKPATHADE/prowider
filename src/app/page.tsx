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
      <section className="rounded-2xl border border-white/10 bg-slate-900/60 p-6 shadow-2xl shadow-cyan-950/30 backdrop-blur-xl transition hover:border-cyan-400/25 sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300">
              <Database className="h-3.5 w-3.5" />
              Neon PostgreSQL + Prisma Transactional Lead Engine
            </span>
            <h1 className="bg-gradient-to-r from-white via-cyan-100 to-emerald-200 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl">
              Prowider — Lead Generation &amp; Automatic Distribution
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Submit customer enquiries without provider selection, distribute each lead atomically
              to exactly three eligible providers with persistent rotation and monthly quotas,
              stream updates in real time via SSE &amp; Neon Realtime, and verify concurrency &amp;
              payment webhooks.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/request-service"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110"
            >
              <ClipboardList className="h-4 w-4" />
              Customer Enquiry Form
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-100 backdrop-blur transition hover:border-cyan-400/40 hover:bg-white/10"
            >
              <Activity className="h-4 w-4 text-cyan-300" />
              8-Provider Dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/25"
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
            className="flex flex-col justify-between rounded-xl border border-white/10 bg-slate-900/55 p-5 shadow-lg shadow-black/25 backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-cyan-400/35 hover:shadow-cyan-950/40"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-200">
                  {service.code}
                </span>
                <span className="text-xs font-medium text-emerald-300">
                  Assigns {service.requiredProviders} Providers
                </span>
              </div>
              <h2 className="text-lg font-semibold text-white">{service.name}</h2>
              <p className="text-sm text-slate-300">{service.description}</p>
            </div>
            <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-xs text-slate-400">
              <div>
                <span className="font-semibold text-slate-200">Mandatory:</span>{' '}
                {service.mandatoryProviderIds.map((id) => `Provider ${id}`).join(', ')}
              </div>
              <div>
                <span className="font-semibold text-slate-200">Rotating Pool:</span>{' '}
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
            accent: 'text-cyan-300',
          },
          {
            icon: CheckCircle2,
            title: 'Strict DB Constraints',
            desc: 'Unique (mobileNumber, serviceId), unique (leadId, providerId), unique webhook eventId, and CHECK (remainingQuota >= 0) constraints.',
            accent: 'text-emerald-300',
          },
          {
            icon: ShieldCheck,
            title: 'HMAC-SHA256 Webhooks',
            desc: 'Subscriptions remain pending until verified webhook confirmation arrives. Replayed or unsigned callbacks are rejected and logged.',
            accent: 'text-violet-300',
          },
          {
            icon: RefreshCw,
            title: 'SSE & Error Recovery',
            desc: 'Database-backed Server-Sent Events push live updates without refresh, while failed emails and pending leads can be safely retried.',
            accent: 'text-amber-300',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-xl border border-white/10 bg-slate-900/55 p-5 shadow-lg shadow-black/20 backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-white/25"
            >
              <Icon className={`mb-3 h-5 w-5 ${card.accent}`} />
              <h3 className="text-sm font-semibold text-white">{card.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{card.desc}</p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
