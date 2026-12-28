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
      <section className="glass-panel p-6 hover:border-cyan-500/35 sm:p-8 dark:hover:border-cyan-400/25">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-600/25 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-700 dark:border-cyan-400/30 dark:text-cyan-300">
              <Database className="h-3.5 w-3.5" />
              Neon PostgreSQL + Prisma Transactional Lead Engine
            </span>
            <h1 className="title-gradient text-2xl sm:text-3xl">
              Prowider — Lead Generation &amp; Automatic Distribution
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-slate-300">
              Submit customer enquiries without provider selection, distribute each lead atomically
              to exactly three eligible providers with persistent rotation and monthly quotas,
              stream updates in real time via SSE &amp; Neon Realtime, and verify concurrency &amp;
              payment webhooks.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link href="/request-service" className="btn-aurora px-4 py-2.5 text-sm">
              <ClipboardList className="h-4 w-4" />
              Customer Enquiry Form
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300/90 bg-white/80 px-4 py-2.5 text-sm font-semibold text-slate-800 backdrop-blur transition hover:border-cyan-500/40 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:border-cyan-400/40 dark:hover:bg-white/10"
            >
              <Activity className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />
              8-Provider Dashboard
            </Link>
            <Link
              href="/test-tools"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-2.5 text-sm font-semibold text-amber-800 transition hover:bg-amber-500/20 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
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
            className="glass-panel flex flex-col justify-between p-5 transition-all hover:-translate-y-0.5 hover:border-cyan-500/35 dark:hover:border-cyan-400/35"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="rounded-lg border border-cyan-600/25 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-800 dark:border-cyan-400/25 dark:text-cyan-200">
                  {service.code}
                </span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Assigns {service.requiredProviders} Providers
                </span>
              </div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                {service.name}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">{service.description}</p>
            </div>
            <div className="mt-4 space-y-1.5 border-t border-slate-200/80 pt-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Mandatory:
                </span>{' '}
                {service.mandatoryProviderIds.map((id) => `Provider ${id}`).join(', ')}
              </div>
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Rotating Pool:
                </span>{' '}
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
            accent: 'text-cyan-600 dark:text-cyan-300',
          },
          {
            icon: CheckCircle2,
            title: 'Strict DB Constraints',
            desc: 'Unique (mobileNumber, serviceId), unique (leadId, providerId), unique webhook eventId, and CHECK (remainingQuota >= 0) constraints.',
            accent: 'text-emerald-600 dark:text-emerald-300',
          },
          {
            icon: ShieldCheck,
            title: 'HMAC-SHA256 Webhooks',
            desc: 'Subscriptions remain pending until verified webhook confirmation arrives. Replayed or unsigned callbacks are rejected and logged.',
            accent: 'text-indigo-600 dark:text-violet-300',
          },
          {
            icon: RefreshCw,
            title: 'SSE & Error Recovery',
            desc: 'Database-backed Server-Sent Events push live updates without refresh, while failed emails and pending leads can be safely retried.',
            accent: 'text-amber-600 dark:text-amber-300',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="glass-panel p-5 transition-all hover:-translate-y-0.5 hover:border-slate-300 dark:hover:border-white/25"
            >
              <Icon className={`mb-3 h-5 w-5 ${card.accent}`} />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{card.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {card.desc}
              </p>
            </div>
          );
        })}
      </section>
    </div>
  );
}
