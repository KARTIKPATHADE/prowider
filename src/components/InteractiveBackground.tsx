'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from './ThemeProvider';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseRadius: number;
  depth: number;
  phase: number;
  colorIdx: number;
  alpha: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  colorIdx: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  secondary?: boolean;
}

const DARK_PALETTE = ['#22d3ee', '#34d399', '#a78bfa', '#38bdf8'];
const LIGHT_PALETTE = ['#0284c7', '#0d9488', '#6366f1', '#059669'];

export function InteractiveBackground() {
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const cursorRingRef = useRef<HTMLDivElement | null>(null);
  const cursorDotRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pointer = {
      targetX: width * 0.5,
      targetY: height * 0.35,
      lastX: width * 0.5,
      lastY: height * 0.35,
      x: width * 0.5,
      y: height * 0.35,
      ringX: width * 0.5,
      ringY: height * 0.35,
      speed: 0,
      active: false,
      hoveringInteractive: false,
    };

    const ripples: Ripple[] = [];
    const sparks: Spark[] = [];
    let particles: Particle[] = [];

    function initParticles() {
      const count = prefersReducedMotion ? 24 : width < 768 ? 38 : 72;
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.55),
        vy: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.55),
        baseRadius: 1.4 + Math.random() * 2.3,
        depth: 0.55 + Math.random() * 0.75,
        phase: Math.random() * Math.PI * 2,
        colorIdx: idx % 4,
        alpha: 0.45 + Math.random() * 0.45,
      }));
    }

    function resize() {
      if (!canvas || !ctx) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (particles.length === 0) {
        initParticles();
      }
    }

    resize();

    function handlePointerMove(e: PointerEvent) {
      const dx = e.clientX - pointer.lastX;
      const dy = e.clientY - pointer.lastY;
      pointer.speed = Math.min(Math.hypot(dx, dy), 45);
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = e.pointerType !== 'touch';
      pointer.hoveringInteractive =
        e.target instanceof Element &&
        Boolean(e.target.closest('a, button, input, select, textarea, label'));

      if (!prefersReducedMotion && pointer.active && pointer.speed > 4 && sparks.length < 36) {
        sparks.push({
          x: e.clientX + (Math.random() - 0.5) * 8,
          y: e.clientY + (Math.random() - 0.5) * 8,
          vx: -dx * 0.08 + (Math.random() - 0.5) * 0.7,
          vy: -dy * 0.08 + (Math.random() - 0.5) * 0.7,
          size: 1.4 + Math.random() * 1.8,
          alpha: 0.72,
          colorIdx: Math.floor(Math.random() * 4),
        });
      }
    }

    function handlePointerDown(e: PointerEvent) {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      if (!prefersReducedMotion) {
        ripples.push(
          {
            x: e.clientX,
            y: e.clientY,
            radius: 6,
            maxRadius: 120,
            alpha: 0.6,
          },
          {
            x: e.clientX,
            y: e.clientY,
            radius: 2,
            maxRadius: 85,
            alpha: 0.45,
            secondary: true,
          }
        );
      }
    }

    function handlePointerLeave() {
      pointer.active = false;
      pointer.hoveringInteractive = false;
    }

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);

    let rafId = 0;

    function tick(now: number) {
      if (!ctx) return;
      const isDark = themeRef.current === 'dark';
      const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;
      const timeSec = now * 0.0015;

      // Smooth interpolation for spotlight & dual cursor reticle
      pointer.x += (pointer.targetX - pointer.x) * 0.15;
      pointer.y += (pointer.targetY - pointer.y) * 0.15;
      pointer.ringX += (pointer.targetX - pointer.ringX) * 0.24;
      pointer.ringY += (pointer.targetY - pointer.ringY) * 0.24;

      if (spotlightRef.current) {
        spotlightRef.current.style.opacity = pointer.active ? '1' : '0.6';
        spotlightRef.current.style.background = isDark
          ? `radial-gradient(580px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, rgba(34, 211, 238, 0.17), rgba(52, 211, 153, 0.09) 36%, rgba(167, 139, 250, 0.06) 62%, transparent 78%)`
          : `radial-gradient(580px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, rgba(14, 165, 233, 0.14), rgba(16, 185, 129, 0.09) 36%, rgba(99, 102, 241, 0.06) 62%, transparent 78%)`;
      }

      if (cursorRingRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          const scale = pointer.hoveringInteractive ? 1.55 : 1;
          cursorRingRef.current.style.opacity = '1';
          cursorRingRef.current.style.transform = `translate3d(${pointer.ringX.toFixed(1)}px, ${pointer.ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale})`;
          cursorRingRef.current.style.borderColor = pointer.hoveringInteractive
            ? isDark
              ? 'rgba(52, 211, 153, 0.9)'
              : 'rgba(5, 150, 105, 0.85)'
            : isDark
              ? 'rgba(34, 211, 238, 0.7)'
              : 'rgba(2, 132, 199, 0.7)';
        } else {
          cursorRingRef.current.style.opacity = '0';
        }
      }

      if (cursorDotRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          cursorDotRef.current.style.opacity = '1';
          cursorDotRef.current.style.transform = `translate3d(${pointer.targetX.toFixed(1)}px, ${pointer.targetY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          cursorDotRef.current.style.opacity = '0';
        }
      }

      ctx.clearRect(0, 0, width, height);

      const maxLinkDist = 148;
      const cursorLinkDist = 205;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        if (!prefersReducedMotion) {
          p.x += p.vx * p.depth;
          p.y += p.vy * p.depth;

          if (p.x < -20) p.x = width + 20;
          else if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          else if (p.y > height + 20) p.y = -20;

          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 34 && dist < cursorLinkDist) {
              // Orbit + gentle magnetic swirl around cursor
              const pull = (1 - dist / cursorLinkDist) * 0.42;
              p.x += (dx / dist) * pull - (dy / dist) * 0.14;
              p.y += (dy / dist) * pull + (dx / dist) * 0.14;
            }
          }
        }

        const pulse = 0.8 + 0.25 * Math.sin(timeSec + p.phase);
        const radius = p.baseRadius * pulse;

        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = palette[p.colorIdx]!;
        ctx.globalAlpha = isDark ? p.alpha : p.alpha * 0.82;
        ctx.fill();

        // Connect neighboring constellation nodes
        for (let j = i + 1; j < particles.length; j++) {
          const other = particles[j]!;
          const dx = p.x - other.x;
          const dy = p.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxLinkDist) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 1)' : 'rgba(2, 132, 199, 1)';
            ctx.globalAlpha = (1 - dist / maxLinkDist) * (isDark ? 0.18 : 0.15);
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Draw dynamic magnetic filament lines directly to the cursor
        if (pointer.active) {
          const dx = pointer.x - p.x;
          const dy = pointer.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < cursorLinkDist) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = isDark ? 'rgba(52, 211, 153, 1)' : 'rgba(13, 148, 136, 1)';
            ctx.globalAlpha = (1 - dist / cursorLinkDist) * (isDark ? 0.45 : 0.36);
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }
        }
      }

      // Draw moving cursor comet sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]!;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.alpha *= 0.91;
        sp.size *= 0.97;
        if (sp.alpha <= 0.03) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fillStyle = palette[sp.colorIdx]!;
        ctx.globalAlpha = sp.alpha;
        ctx.fill();
      }

      // Draw concentric click shockwave ripples
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]!;
        rp.radius += rp.secondary ? 3.1 : 4.1;
        rp.alpha *= 0.92;
        if (rp.alpha <= 0.02 || rp.radius >= rp.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
        ctx.strokeStyle = rp.secondary
          ? isDark
            ? 'rgba(167, 139, 250, 1)'
            : 'rgba(99, 102, 241, 1)'
          : isDark
            ? 'rgba(34, 211, 238, 1)'
            : 'rgba(2, 132, 199, 1)';
        ctx.globalAlpha = rp.alpha;
        ctx.lineWidth = rp.secondary ? 1.2 : 1.7;
        ctx.stroke();
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('mouseleave', handlePointerLeave);
    };
  }, []);

  const isDark = theme === 'dark';

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#f4f7fb] transition-colors duration-300 dark:bg-[#050816]"
      >
        {/* Animated gradient aurora orbs tuned for both dark & light mode */}
        <div className="aurora-blob-a absolute -top-36 -left-24 h-[34rem] w-[34rem] rounded-full bg-sky-400/25 blur-[125px] dark:bg-cyan-500/22" />
        <div className="aurora-blob-b absolute top-1/4 -right-24 h-[32rem] w-[32rem] rounded-full bg-indigo-400/20 blur-[130px] dark:bg-violet-600/22" />
        <div className="aurora-blob-c absolute -bottom-32 left-1/3 h-[30rem] w-[30rem] rounded-full bg-emerald-400/20 blur-[125px] dark:bg-emerald-500/18" />

        {/* Sweeping aurora light ribbon */}
        <div className="aurora-beam absolute top-1/4 -left-1/4 h-48 w-[150%] rounded-full bg-gradient-to-r from-sky-400/10 via-emerald-400/15 to-indigo-400/10 blur-[80px] dark:from-cyan-400/12 dark:via-emerald-400/15 dark:to-violet-500/14" />

        {/* Drifting coordinate grid */}
        <div className={`absolute inset-0 ${isDark ? 'cyber-grid-dark opacity-40' : 'cyber-grid-light opacity-55'}`} />

        {/* Multi-depth constellation canvas + magnetic cursor links + comet sparks */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Live mouse radial spotlight */}
        <div ref={spotlightRef} className="absolute inset-0 transition-opacity duration-300" />
      </div>

      {/* Smooth trailing dual-ring cursor tracker (desktop pointer) */}
      <div
        ref={cursorRingRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-10 w-10 items-center justify-center rounded-full border border-sky-600/65 bg-sky-500/5 shadow-[0_0_24px_rgba(2,132,199,0.22)] transition-[opacity,border-color] duration-200 md:flex dark:border-cyan-400/70 dark:bg-cyan-400/5 dark:shadow-[0_0_24px_rgba(34,211,238,0.35)]"
        style={{ opacity: 0 }}
      >
        <span className="cursor-reticle-spin h-7 w-7 rounded-full border border-dashed border-teal-600/45 dark:border-emerald-300/45" />
      </div>
      <div
        ref={cursorDotRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-2 w-2 rounded-full bg-teal-600 shadow-[0_0_10px_rgba(13,148,136,0.75)] transition-opacity duration-200 md:block dark:bg-emerald-300 dark:shadow-[0_0_12px_rgba(52,211,153,0.95)]"
        style={{ opacity: 0 }}
      />
    </>
  );
}
