'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, ClipboardList, FlaskConical, Layers, Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Layers },
  { href: '/request-service', label: 'Request Service', icon: ClipboardList },
  { href: '/dashboard', label: 'Provider Dashboard', icon: Activity },
  { href: '/test-tools', label: 'Test Tools', icon: FlaskConical },
];

export function Navbar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/75 shadow-sm shadow-sky-950/5 backdrop-blur-xl transition-colors duration-300 dark:border-white/10 dark:bg-[#070b1e]/75 dark:shadow-lg dark:shadow-cyan-950/20">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="group flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 via-teal-500 to-emerald-500 text-sm font-extrabold text-white shadow-md shadow-cyan-500/25 transition-transform group-hover:scale-105 dark:from-cyan-400 dark:via-teal-400 dark:to-emerald-400 dark:text-slate-950">
            P
          </span>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
              Prowider
            </div>
            <div className="text-[11px] text-teal-700/80 dark:text-cyan-200/75">
              Lead Generation &amp; Auto-Distribution
            </div>
          </div>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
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
                      ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 font-semibold text-white shadow-md shadow-cyan-500/25 dark:from-cyan-400 dark:to-emerald-400 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/80 bg-white/80 px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-cyan-500/40 hover:bg-white dark:border-white/15 dark:bg-white/5 dark:text-cyan-200 dark:hover:border-cyan-400/40 dark:hover:bg-white/10"
          >
            {isDark ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-300" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
