import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { InteractiveBackground } from '@/components/InteractiveBackground';
import { Navbar } from '@/components/Navbar';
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="relative min-h-full flex flex-col bg-[#050816] text-slate-100 font-sans selection:bg-cyan-400/30 selection:text-cyan-100">
        <InteractiveBackground />
        <Navbar />
        <main className="relative z-10 flex-1">{children}</main>
      </body>
    </html>
  );
}
