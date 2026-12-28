'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from './ThemeProvider';

interface BokehOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  phase: number;
  orbitSpeed: number;
}

interface TrailPoint {
  x: number;
  y: number;
  hue: number;
  alpha: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  hue: number;
  alpha: number;
}

interface RippleRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  hue: number;
  alpha: number;
  lineWidth: number;
}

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
      targetY: height * 0.4,
      lastX: width * 0.5,
      lastY: height * 0.4,
      x: width * 0.5,
      y: height * 0.4,
      ringX: width * 0.5,
      ringY: height * 0.4,
      hue: 190,
      active: false,
      hoveringInteractive: false,
    };

    let orbs: BokehOrb[] = [];
    const trail: TrailPoint[] = [];
    const sparks: BurstParticle[] = [];
    const rings: RippleRing[] = [];

    function initOrbs() {
      const count = prefersReducedMotion ? 16 : width < 768 ? 26 : 44;
      orbs = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.65),
        vy: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.65),
        radius: 2 + Math.random() * 4.5,
        hue: (idx * (360 / count)) % 360,
        phase: Math.random() * Math.PI * 2,
        orbitSpeed: 0.6 + Math.random() * 1.1,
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
      if (orbs.length === 0) {
        initOrbs();
      }
    }

    resize();

    function handlePointerMove(e: PointerEvent) {
      const dx = e.clientX - pointer.lastX;
      const dy = e.clientY - pointer.lastY;
      const speed = Math.min(Math.hypot(dx, dy), 50);
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = e.pointerType !== 'touch';
      pointer.hoveringInteractive =
        e.target instanceof Element &&
        Boolean(e.target.closest('a, button, input, select, textarea, label'));

      if (!prefersReducedMotion && pointer.active) {
        pointer.hue = (pointer.hue + Math.max(1.5, speed * 0.45)) % 360;
        trail.push({
          x: e.clientX,
          y: e.clientY,
          hue: pointer.hue,
          alpha: 0.9,
        });
        if (trail.length > 34) {
          trail.shift();
        }

        if (speed > 3 && sparks.length < 75) {
          const emitCount = speed > 16 ? 2 : 1;
          for (let i = 0; i < emitCount; i++) {
            const angle = Math.random() * Math.PI * 2;
            const boost = 0.6 + Math.random() * 1.4;
            sparks.push({
              x: e.clientX + (Math.random() - 0.5) * 6,
              y: e.clientY + (Math.random() - 0.5) * 6,
              vx: Math.cos(angle) * boost - dx * 0.06,
              vy: Math.sin(angle) * boost - dy * 0.06,
              size: 1.5 + Math.random() * 2.4,
              hue: (pointer.hue + Math.random() * 75) % 360,
              alpha: 0.9,
            });
          }
        }
      }
    }

    function handlePointerDown(e: PointerEvent) {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      if (prefersReducedMotion) return;

      const baseHue = pointer.hue;
      // Multi-hue concentric shockwaves
      for (let i = 0; i < 3; i++) {
        rings.push({
          x: e.clientX,
          y: e.clientY,
          radius: 6 + i * 5,
          maxRadius: 110 + i * 32,
          hue: (baseHue + i * 55) % 360,
          alpha: 0.72 - i * 0.14,
          lineWidth: 2 - i * 0.35,
        });
      }
      // Rainbow firework micro-sparks on click
      for (let i = 0; i < 14 && sparks.length < 95; i++) {
        const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.25;
        const speed = 1.8 + Math.random() * 2.8;
        sparks.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 2 + Math.random() * 2.2,
          hue: (baseHue + i * 26) % 360,
          alpha: 0.95,
        });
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
      const t = now * 0.0012;
      const sat = isDark ? 92 : 82;
      const orbLight = isDark ? 64 : 47;
      const waveLight = isDark ? 62 : 48;

      if (!prefersReducedMotion) {
        pointer.hue = (pointer.hue + 0.35) % 360;
      }

      pointer.x += (pointer.targetX - pointer.x) * 0.16;
      pointer.y += (pointer.targetY - pointer.y) * 0.16;
      pointer.ringX += (pointer.targetX - pointer.ringX) * 0.24;
      pointer.ringY += (pointer.targetY - pointer.ringY) * 0.24;

      if (spotlightRef.current) {
        const h1 = pointer.hue;
        const h2 = (pointer.hue + 75) % 360;
        const h3 = (pointer.hue + 165) % 360;
        spotlightRef.current.style.opacity = pointer.active ? '1' : '0.6';
        spotlightRef.current.style.background = isDark
          ? `radial-gradient(620px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, hsla(${h1.toFixed(0)}, 92%, 62%, 0.18), hsla(${h2.toFixed(0)}, 90%, 60%, 0.1) 36%, hsla(${h3.toFixed(0)}, 88%, 62%, 0.06) 64%, transparent 80%)`
          : `radial-gradient(620px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, hsla(${h1.toFixed(0)}, 85%, 52%, 0.16), hsla(${h2.toFixed(0)}, 82%, 48%, 0.1) 36%, hsla(${h3.toFixed(0)}, 80%, 52%, 0.06) 64%, transparent 80%)`;
      }

      if (cursorRingRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          const scale = pointer.hoveringInteractive ? 1.55 : 1;
          cursorRingRef.current.style.opacity = '1';
          cursorRingRef.current.style.transform = `translate3d(${pointer.ringX.toFixed(1)}px, ${pointer.ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale})`;
        } else {
          cursorRingRef.current.style.opacity = '0';
        }
      }

      if (cursorDotRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          cursorDotRef.current.style.opacity = '1';
          cursorDotRef.current.style.backgroundColor = `hsl(${pointer.hue.toFixed(0)}, ${sat}%, ${isDark ? 70 : 48}%)`;
          cursorDotRef.current.style.boxShadow = `0 0 14px hsl(${pointer.hue.toFixed(0)}, 95%, 60%)`;
          cursorDotRef.current.style.transform = `translate3d(${pointer.targetX.toFixed(1)}px, ${pointer.targetY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        } else {
          cursorDotRef.current.style.opacity = '0';
        }
      }

      ctx.clearRect(0, 0, width, height);

      // 1. Flowing full-spectrum sine aurora waves reacting to cursor vertical position
      const waveCount = 5;
      const stepX = width < 768 ? 28 : 22;
      for (let w = 0; w < waveCount; w++) {
        const baseY = height * (0.18 + w * 0.16);
        const hueShift = (t * 28 + w * 62) % 360;
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, `hsla(${hueShift}, ${sat}%, ${waveLight}%, ${isDark ? 0.22 : 0.18})`);
        grad.addColorStop(0.25, `hsla(${(hueShift + 70) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.28 : 0.22})`);
        grad.addColorStop(0.5, `hsla(${(hueShift + 145) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.3 : 0.24})`);
        grad.addColorStop(0.75, `hsla(${(hueShift + 220) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.26 : 0.2})`);
        grad.addColorStop(1, `hsla(${(hueShift + 295) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.2 : 0.16})`);

        ctx.beginPath();
        for (let x = -stepX; x <= width + stepX; x += stepX) {
          let mouseBend = 0;
          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = baseY - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 260) {
              mouseBend = (1 - dist / 260) * Math.sin((dx / 260) * Math.PI) * 38;
            }
          }
          const y =
            baseY +
            Math.sin(x * 0.0042 + t * (0.9 + w * 0.16) + w * 1.3) * (24 + w * 4) +
            Math.cos(x * 0.0021 - t * 0.7 + w) * 14 +
            mouseBend;
          if (x === -stepX) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2 + (w % 2) * 0.8;
        ctx.stroke();
      }

      // 2. Full-spectrum bokeh orbs drifting and swirling gently toward cursor
      for (let i = 0; i < orbs.length; i++) {
        const orb = orbs[i]!;
        if (!prefersReducedMotion) {
          orb.hue = (orb.hue + 0.25) % 360;
          orb.x += orb.vx + Math.cos(t * orb.orbitSpeed + orb.phase) * 0.22;
          orb.y += orb.vy + Math.sin(t * orb.orbitSpeed + orb.phase) * 0.22;

          if (orb.x < -30) orb.x = width + 30;
          else if (orb.x > width + 30) orb.x = -30;
          if (orb.y < -30) orb.y = height + 30;
          else if (orb.y > height + 30) orb.y = -30;

          if (pointer.active) {
            const dx = pointer.x - orb.x;
            const dy = pointer.y - orb.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 36 && dist < 210) {
              const force = (1 - dist / 210) * 0.52;
              orb.x += (dx / dist) * force - (dy / dist) * 0.22;
              orb.y += (dy / dist) * force + (dx / dist) * 0.22;
            }
          }
        }

        const r = orb.radius * (0.85 + 0.25 * Math.sin(t * 2 + orb.phase));
        const glow = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, r * 3.4);
        glow.addColorStop(0, `hsla(${orb.hue.toFixed(0)}, ${sat}%, ${orbLight}%, ${isDark ? 0.72 : 0.58})`);
        glow.addColorStop(0.45, `hsla(${(orb.hue + 35) % 360}, ${sat}%, ${orbLight}%, ${isDark ? 0.24 : 0.18})`);
        glow.addColorStop(1, 'transparent');

        ctx.beginPath();
        ctx.arc(orb.x, orb.y, r * 3.4, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        if (pointer.active) {
          const dx = pointer.x - orb.x;
          const dy = pointer.y - orb.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 175) {
            ctx.beginPath();
            ctx.moveTo(orb.x, orb.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = `hsla(${orb.hue.toFixed(0)}, ${sat}%, ${orbLight}%, ${(1 - dist / 175) * (isDark ? 0.42 : 0.32)})`;
            ctx.lineWidth = 1.25;
            ctx.stroke();
          }
        }
      }

      // 3. Smooth rainbow ribbon trail following cursor movement
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i]!.alpha *= 0.91;
        if (trail[i]!.alpha < 0.03) {
          trail.splice(i, 1);
        }
      }
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1]!;
          const curr = trail[i]!;
          const progress = i / trail.length;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `hsla(${curr.hue.toFixed(0)}, ${sat}%, ${orbLight}%, ${curr.alpha * progress * (isDark ? 0.85 : 0.72)})`;
          ctx.lineWidth = 1.5 + progress * 4.5;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // 4. Prismatic sparks from cursor motion & clicks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]!;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.97;
        sp.vy *= 0.97;
        sp.alpha *= 0.93;
        sp.size *= 0.98;
        if (sp.alpha <= 0.03) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${sp.hue.toFixed(0)}, ${sat}%, ${orbLight}%, ${sp.alpha})`;
        ctx.fill();
      }

      // 5. Multi-hue shockwave ripple rings on click
      for (let i = rings.length - 1; i >= 0; i--) {
        const rg = rings[i]!;
        rg.radius += 3.8;
        rg.alpha *= 0.93;
        if (rg.alpha <= 0.02 || rg.radius >= rg.maxRadius) {
          rings.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `hsla(${rg.hue.toFixed(0)}, ${sat}%, ${orbLight}%, ${rg.alpha})`;
        ctx.lineWidth = rg.lineWidth;
        ctx.stroke();
      }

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
        {/* Full-spectrum multi-color morphing aurora wash */}
        <div className="prism-blob-a absolute -top-36 -left-24 h-[34rem] w-[34rem] bg-gradient-to-br from-rose-400/25 via-amber-300/22 to-cyan-400/22 blur-[125px] dark:from-rose-500/22 dark:via-amber-400/18 dark:to-cyan-500/22" />
        <div className="prism-blob-b absolute top-1/4 -right-24 h-[33rem] w-[33rem] bg-gradient-to-bl from-fuchsia-400/22 via-indigo-400/22 to-emerald-400/20 blur-[130px] dark:from-fuchsia-500/22 dark:via-violet-600/24 dark:to-teal-400/18" />
        <div className="prism-blob-c absolute -bottom-32 left-1/3 h-[31rem] w-[31rem] rounded-full bg-gradient-to-tr from-emerald-400/22 via-sky-400/22 to-pink-400/20 blur-[125px] dark:from-emerald-500/20 dark:via-sky-500/20 dark:to-pink-500/20" />

        {/* Sweeping rainbow ribbon */}
        <div
          className="prism-sweep absolute top-1/4 -left-1/4 h-52 w-[150%] rounded-full blur-[85px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(244,63,94,0.15), rgba(245,158,11,0.15), rgba(16,185,129,0.15), rgba(6,182,212,0.15), rgba(139,92,246,0.16), rgba(236,72,153,0.15))',
          }}
        />

        {/* Drifting prismatic dot + coordinate mesh */}
        <div className={`absolute inset-0 ${isDark ? 'prism-grid-dark opacity-40' : 'prism-grid-light opacity-55'}`} />

        {/* Flowing rainbow waves, spectrum bokeh, comet ribbon & shockwaves */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Live hue-cycling cursor spotlight */}
        <div ref={spotlightRef} className="absolute inset-0 transition-opacity duration-300" />
      </div>

      {/* Prismatic spinning cursor halo + live color dot */}
      <div
        ref={cursorRingRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-10 w-10 items-center justify-center rounded-full p-[1.5px] transition-opacity duration-200 md:flex"
        style={{ opacity: 0 }}
      >
        <div className="prism-ring-spin flex h-full w-full items-center justify-center rounded-full p-[2px] shadow-[0_0_24px_rgba(168,85,247,0.35)]">
          <div className="h-full w-full rounded-full bg-white/75 backdrop-blur-xs dark:bg-[#050816]/75" />
        </div>
      </div>
      <div
        ref={cursorDotRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-2.5 w-2.5 rounded-full transition-opacity duration-200 md:block"
        style={{ opacity: 0 }}
      />
    </>
  );
}
