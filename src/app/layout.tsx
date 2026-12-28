import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { InteractiveBackground } from '@/components/InteractiveBackground';
import { Navbar } from '@/components/Navbar';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Prowider — Lead Generation & Automatic Distribution System',
  description:
    'Transactional lead generation, deterministic multi-provider allocation, real-time SSE dashboard, and webhook-driven subscription platform.',
};

const THEME_INIT_SCRIPT = `(function(){try{var k='prowider-theme';var s=localStorage.getItem(k);var t=s==='light'||s==='dark'?s:(window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');var r=document.documentElement;r.classList.toggle('dark',t==='dark');r.dataset.theme=t;r.style.colorScheme=t;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="relative flex min-h-full flex-col bg-[#f4f7fb] font-sans text-slate-900 selection:bg-cyan-500/25 selection:text-cyan-950 dark:bg-[#050816] dark:text-slate-100 dark:selection:bg-cyan-400/30 dark:selection:text-cyan-100">
        <ThemeProvider>
          <InteractiveBackground />
          <Navbar />
          <main className="relative z-10 flex-1">{children}</main>
        </ThemeProvider>
      </body>
    </html>
  );
}
