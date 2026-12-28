'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, ClipboardList, FlaskConical, Layers } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Layers },
  { href: '/request-service', label: 'Request Service', icon: ClipboardList },
  { href: '/dashboard', label: 'Provider Dashboard', icon: Activity },
  { href: '/test-tools', label: 'Test Tools', icon: FlaskConical },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#070b1e]/75 backdrop-blur-xl shadow-lg shadow-cyan-950/20">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 via-teal-400 to-emerald-400 text-sm font-extrabold text-slate-950 shadow-md shadow-cyan-500/25 transition-transform group-hover:scale-105">
            P
          </span>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">Prowider</div>
            <div className="text-[11px] text-cyan-200/75">
              Lead Generation &amp; Auto-Distribution
            </div>
          </div>
        </Link>

        <nav className="flex flex-wrap items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 font-semibold text-slate-950 shadow-md shadow-cyan-500/25'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
