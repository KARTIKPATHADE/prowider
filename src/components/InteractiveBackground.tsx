'use client';

import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

const PALETTE = ['#22d3ee', '#34d399', '#a78bfa', '#38bdf8'];

export function InteractiveBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const cursorRingRef = useRef<HTMLDivElement | null>(null);
  const cursorDotRef = useRef<HTMLDivElement | null>(null);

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
      x: width * 0.5,
      y: height * 0.35,
      ringX: width * 0.5,
      ringY: height * 0.35,
      active: false,
      hoveringInteractive: false,
    };

    const ripples: Ripple[] = [];
    let particles: Particle[] = [];

    function initParticles() {
      const count = prefersReducedMotion ? 22 : width < 768 ? 34 : 64;
      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.48),
        vy: (Math.random() - 0.5) * (prefersReducedMotion ? 0.1 : 0.48),
        radius: 1.4 + Math.random() * 2.1,
        color: PALETTE[idx % PALETTE.length]!,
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
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = e.pointerType !== 'touch';
      pointer.hoveringInteractive =
        e.target instanceof Element &&
        Boolean(e.target.closest('a, button, input, select, textarea, label'));
    }

    function handlePointerDown(e: PointerEvent) {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      if (!prefersReducedMotion) {
        ripples.push({
          x: e.clientX,
          y: e.clientY,
          radius: 8,
          maxRadius: 115,
          alpha: 0.55,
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

    function tick() {
      if (!ctx) return;

      // Smooth interpolation for cursor spotlight and trailing ring
      pointer.x += (pointer.targetX - pointer.x) * 0.14;
      pointer.y += (pointer.targetY - pointer.y) * 0.14;
      pointer.ringX += (pointer.targetX - pointer.ringX) * 0.22;
      pointer.ringY += (pointer.targetY - pointer.ringY) * 0.22;

      if (spotlightRef.current) {
        const opacity = pointer.active ? '1' : '0.55';
        spotlightRef.current.style.opacity = opacity;
        spotlightRef.current.style.background = `radial-gradient(560px circle at ${pointer.x.toFixed(1)}px ${pointer.y.toFixed(1)}px, rgba(34, 211, 238, 0.16), rgba(52, 211, 153, 0.08) 38%, rgba(167, 139, 250, 0.05) 62%, transparent 78%)`;
      }

      if (cursorRingRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          const scale = pointer.hoveringInteractive ? 1.55 : 1;
          cursorRingRef.current.style.opacity = '1';
          cursorRingRef.current.style.transform = `translate3d(${pointer.ringX.toFixed(1)}px, ${pointer.ringY.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale})`;
          cursorRingRef.current.style.borderColor = pointer.hoveringInteractive
            ? 'rgba(52, 211, 153, 0.85)'
            : 'rgba(34, 211, 238, 0.65)';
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

      const maxLinkDist = 145;
      const cursorLinkDist = 190;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]!;
        if (!prefersReducedMotion) {
          p.x += p.vx;
          p.y += p.vy;

          if (p.x < -20) p.x = width + 20;
          else if (p.x > width + 20) p.x = -20;
          if (p.y < -20) p.y = height + 20;
          else if (p.y > height + 20) p.y = -20;

          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 28 && dist < cursorLinkDist) {
              // Gentle gravitational pull toward moving cursor
              p.x += (dx / dist) * 0.28;
              p.y += (dy / dist) * 0.28;
            }
          }
        }

        // Draw particle core
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();

        // Connect neighboring particles
        for (let j = i + 1; j < particles.length; j++) {
          const other = particles[j]!;
          const dx = p.x - other.x;
          const dy = p.y - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxLinkDist) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(other.x, other.y);
            ctx.strokeStyle = 'rgba(56, 189, 248, 1)';
            ctx.globalAlpha = (1 - dist / maxLinkDist) * 0.16;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        // Connect nearby particles directly to moving mouse cursor
        if (pointer.active) {
          const dx = pointer.x - p.x;
          const dy = pointer.y - p.y;
          const dist = Math.hypot(dx, dy);
          if (dist < cursorLinkDist) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = 'rgba(52, 211, 153, 1)';
            ctx.globalAlpha = (1 - dist / cursorLinkDist) * 0.42;
            ctx.lineWidth = 1.15;
            ctx.stroke();
          }
        }
      }

      // Draw click/tap ripple pulses
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]!;
        rp.radius += 3.6;
        rp.alpha *= 0.93;
        if (rp.alpha <= 0.02 || rp.radius >= rp.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(34, 211, 238, 1)';
        ctx.globalAlpha = rp.alpha;
        ctx.lineWidth = 1.5;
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

  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050816]"
      >
        {/* Animated gradient aurora orbs */}
        <div className="aurora-blob-a absolute -top-32 -left-24 h-[34rem] w-[34rem] rounded-full bg-cyan-500/20 blur-[120px]" />
        <div className="aurora-blob-b absolute top-1/4 -right-24 h-[32rem] w-[32rem] rounded-full bg-violet-600/20 blur-[125px]" />
        <div className="aurora-blob-c absolute -bottom-32 left-1/3 h-[30rem] w-[30rem] rounded-full bg-emerald-500/15 blur-[120px]" />

        {/* Subtle cyber coordinate grid overlay */}
        <div className="cyber-grid absolute inset-0 opacity-35" />

        {/* Interactive canvas constellation + cursor attraction lines */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Live mouse spotlight glow */}
        <div
          ref={spotlightRef}
          className="absolute inset-0 transition-opacity duration-300"
        />
      </div>

      {/* Smooth trailing cursor tracker ring + center spark (desktop pointers) */}
      <div
        ref={cursorRingRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-9 w-9 rounded-full border border-cyan-400/65 bg-cyan-400/5 shadow-[0_0_24px_rgba(34,211,238,0.35)] transition-[opacity,border-color] duration-200 md:block"
        style={{ opacity: 0 }}
      />
      <div
        ref={cursorDotRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.95)] transition-opacity duration-200 md:block"
        style={{ opacity: 0 }}
      />
    </>
  );
}
