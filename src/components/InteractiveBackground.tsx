'use client';

import { useEffect, useRef } from 'react';
import { useTheme } from './ThemeProvider';

interface PrismShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  hue: number;
  phase: number;
  driftSpeed: number;
  kind: 'diamond' | 'star';
}

interface TrailPoint {
  x: number;
  y: number;
  hue: number;
  alpha: number;
  speed: number;
}

interface SparkNeedle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  width: number;
  hue: number;
  alpha: number;
}

interface PolygonPulse {
  x: number;
  y: number;
  size: number;
  maxSize: number;
  angle: number;
  spin: number;
  hue: number;
  alpha: number;
  lineWidth: number;
  points: number;
}

function drawDiamond(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.lineTo(rx, 0);
  ctx.lineTo(0, ry);
  ctx.lineTo(-rx, 0);
  ctx.closePath();
  ctx.restore();
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerRadius: number,
  innerRadius: number,
  angle: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerRadius : innerRadius;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.restore();
}

export function InteractiveBackground() {
  const { theme } = useTheme();
  const themeRef = useRef(theme);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const cursorFrameRef = useRef<HTMLDivElement | null>(null);
  const cursorStarRef = useRef<HTMLDivElement | null>(null);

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
      frameX: width * 0.5,
      frameY: height * 0.4,
      frameAngle: 45,
      frameScale: 1,
      hue: 195,
      active: false,
      hoveringInteractive: false,
    };

    let shards: PrismShard[] = [];
    const trail: TrailPoint[] = [];
    const sparks: SparkNeedle[] = [];
    const pulses: PolygonPulse[] = [];

    function initShards() {
      const count = prefersReducedMotion ? 14 : width < 768 ? 24 : 42;
      shards = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (prefersReducedMotion ? 0.08 : 0.55),
        vy: (Math.random() - 0.5) * (prefersReducedMotion ? 0.08 : 0.55),
        size: 3.5 + Math.random() * 5.5,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.018,
        hue: (idx * (360 / count)) % 360,
        phase: Math.random() * Math.PI * 2,
        driftSpeed: 0.55 + Math.random() * 1.1,
        kind: idx % 3 === 0 ? 'star' : 'diamond',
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
      if (shards.length === 0) {
        initShards();
      }
    }

    resize();

    function handlePointerMove(e: PointerEvent) {
      const dx = e.clientX - pointer.lastX;
      const dy = e.clientY - pointer.lastY;
      const speed = Math.min(Math.hypot(dx, dy), 52);
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = e.pointerType !== 'touch';
      pointer.hoveringInteractive =
        e.target instanceof Element &&
        Boolean(e.target.closest('a, button, input, select, textarea, label'));

      if (!prefersReducedMotion && pointer.active) {
        pointer.hue = (pointer.hue + Math.max(1.8, speed * 0.55)) % 360;
        trail.push({
          x: e.clientX,
          y: e.clientY,
          hue: pointer.hue,
          alpha: 0.92,
          speed,
        });
        if (trail.length > 36) {
          trail.shift();
        }

        // Directional rainbow needle sparks flying off the cursor ribbon
        if (speed > 3.5 && sparks.length < 75) {
          const emitCount = speed > 18 ? 2 : 1;
          for (let i = 0; i < emitCount; i++) {
            const spreadAngle = Math.atan2(dy, dx) + Math.PI + (Math.random() - 0.5) * 1.4;
            const boost = 1.1 + Math.random() * 1.8;
            sparks.push({
              x: e.clientX + (Math.random() - 0.5) * 6,
              y: e.clientY + (Math.random() - 0.5) * 6,
              vx: Math.cos(spreadAngle) * boost,
              vy: Math.sin(spreadAngle) * boost,
              length: 6 + Math.random() * 9,
              width: 1.4 + Math.random() * 1.3,
              hue: (pointer.hue + Math.random() * 85) % 360,
              alpha: 0.92,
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
      // Nested rotating 4-point star & diamond shockwaves (zero circles)
      for (let i = 0; i < 3; i++) {
        pulses.push({
          x: e.clientX,
          y: e.clientY,
          size: 10 + i * 7,
          maxSize: 105 + i * 30,
          angle: i * (Math.PI / 4),
          spin: (i % 2 === 0 ? 1 : -1) * (0.018 + i * 0.006),
          hue: (baseHue + i * 65) % 360,
          alpha: 0.78 - i * 0.14,
          lineWidth: 2 - i * 0.3,
          points: i === 1 ? 8 : 4,
        });
      }

      // Prismatic shard burst on click
      for (let i = 0; i < 14 && sparks.length < 95; i++) {
        const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.2;
        const speed = 2.2 + Math.random() * 3.1;
        sparks.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          length: 8 + Math.random() * 9,
          width: 1.6 + Math.random() * 1.4,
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
      const sat = isDark ? 92 : 84;
      const prismLight = isDark ? 65 : 46;
      const waveLight = isDark ? 62 : 48;

      if (!prefersReducedMotion) {
        pointer.hue = (pointer.hue + 0.45) % 360;
      }

      pointer.x += (pointer.targetX - pointer.x) * 0.16;
      pointer.y += (pointer.targetY - pointer.y) * 0.16;
      pointer.frameX += (pointer.targetX - pointer.frameX) * 0.24;
      pointer.frameY += (pointer.targetY - pointer.frameY) * 0.24;

      // Smooth angle transition: square [ ] lock on interactive hover, rotating diamond prism otherwise
      const targetAngle = pointer.hoveringInteractive ? 0 : (t * 24) % 360;
      const angleDiff = ((((targetAngle - pointer.frameAngle) % 360) + 540) % 360) - 180;
      pointer.frameAngle =
        (pointer.frameAngle + angleDiff * (pointer.hoveringInteractive ? 0.2 : 0.08) + 360) % 360;
      pointer.frameScale += ((pointer.hoveringInteractive ? 1.32 : 1) - pointer.frameScale) * 0.2;

      if (spotlightRef.current) {
        const h1 = pointer.hue;
        const h2 = (pointer.hue + 85) % 360;
        const h3 = (pointer.hue + 175) % 360;
        const px = `${pointer.x.toFixed(1)}px`;
        const py = `${pointer.y.toFixed(1)}px`;
        spotlightRef.current.style.opacity = pointer.active ? '1' : '0.55';
        // Crossed elliptical aurora light beams (no circular spotlight)
        spotlightRef.current.style.background = isDark
          ? [
              `radial-gradient(840px 180px at ${px} ${py}, hsla(${h1.toFixed(0)}, 92%, 62%, 0.16), hsla(${h2.toFixed(0)}, 90%, 60%, 0.08) 45%, transparent 78%)`,
              `radial-gradient(200px 580px at ${px} ${py}, hsla(${h3.toFixed(0)}, 90%, 62%, 0.14), transparent 76%)`,
            ].join(', ')
          : [
              `radial-gradient(840px 180px at ${px} ${py}, hsla(${h1.toFixed(0)}, 85%, 52%, 0.15), hsla(${h2.toFixed(0)}, 82%, 48%, 0.08) 45%, transparent 78%)`,
              `radial-gradient(200px 580px at ${px} ${py}, hsla(${h3.toFixed(0)}, 84%, 50%, 0.12), transparent 76%)`,
            ].join(', ');
      }

      if (cursorFrameRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          cursorFrameRef.current.style.opacity = '1';
          cursorFrameRef.current.style.transform = `translate3d(${pointer.frameX.toFixed(1)}px, ${pointer.frameY.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${pointer.frameAngle.toFixed(1)}deg) scale(${pointer.frameScale.toFixed(3)})`;
          cursorFrameRef.current.style.filter = `hue-rotate(${pointer.hue.toFixed(0)}deg)`;
        } else {
          cursorFrameRef.current.style.opacity = '0';
        }
      }

      if (cursorStarRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          const starSpin = pointer.hoveringInteractive ? 45 : -(t * 36) % 360;
          cursorStarRef.current.style.opacity = '1';
          cursorStarRef.current.style.color = `hsl(${pointer.hue.toFixed(0)}, ${sat}%, ${isDark ? 72 : 46}%)`;
          cursorStarRef.current.style.filter = `drop-shadow(0 0 8px hsla(${pointer.hue.toFixed(0)}, 95%, 58%, 0.85))`;
          cursorStarRef.current.style.transform = `translate3d(${pointer.targetX.toFixed(1)}px, ${pointer.targetY.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${starSpin.toFixed(1)}deg)`;
        } else {
          cursorStarRef.current.style.opacity = '0';
        }
      }

      ctx.clearRect(0, 0, width, height);

      // 1. Flowing full-spectrum sine aurora ribbons reacting magnetically to cursor
      const waveCount = 5;
      const stepX = width < 768 ? 28 : 22;
      for (let w = 0; w < waveCount; w++) {
        const baseY = height * (0.16 + w * 0.165);
        const hueShift = (t * 28 + w * 62) % 360;
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, `hsla(${hueShift}, ${sat}%, ${waveLight}%, ${isDark ? 0.24 : 0.18})`);
        grad.addColorStop(0.25, `hsla(${(hueShift + 72) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.3 : 0.24})`);
        grad.addColorStop(0.5, `hsla(${(hueShift + 148) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.32 : 0.25})`);
        grad.addColorStop(0.75, `hsla(${(hueShift + 224) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.28 : 0.21})`);
        grad.addColorStop(1, `hsla(${(hueShift + 300) % 360}, ${sat}%, ${waveLight}%, ${isDark ? 0.22 : 0.17})`);

        ctx.beginPath();
        for (let x = -stepX; x <= width + stepX; x += stepX) {
          let mouseBend = 0;
          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = baseY - pointer.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 260) {
              mouseBend = (1 - dist / 260) * Math.sin((dx / 260) * Math.PI) * 40;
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

      // 2. Faceted prism diamonds & 4-point stars + geometric rainbow constellation web
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i]!;
        if (!prefersReducedMotion) {
          s.hue = (s.hue + 0.25) % 360;
          s.angle += s.spin;
          s.x += s.vx + Math.cos(t * s.driftSpeed + s.phase) * 0.22;
          s.y += s.vy + Math.sin(t * s.driftSpeed + s.phase) * 0.22;

          if (s.x < -30) s.x = width + 30;
          else if (s.x > width + 30) s.x = -30;
          if (s.y < -30) s.y = height + 30;
          else if (s.y > height + 30) s.y = -30;

          if (pointer.active) {
            const dx = pointer.x - s.x;
            const dy = pointer.y - s.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 34 && dist < 215) {
              const pull = (1 - dist / 215) * 0.45;
              s.x += (dx / dist) * pull - (dy / dist) * 0.18;
              s.y += (dy / dist) * pull + (dx / dist) * 0.18;
            }
          }
        }

        const pulseScale = 0.88 + 0.22 * Math.sin(t * 2 + s.phase);
        const radius = s.size * pulseScale;

        if (s.kind === 'star') {
          drawFourPointStar(ctx, s.x, s.y, radius * 1.4, radius * 0.38, s.angle);
        } else {
          drawDiamond(ctx, s.x, s.y, radius * 0.78, radius * 1.35, s.angle);
        }
        ctx.fillStyle = `hsla(${s.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${isDark ? 0.58 : 0.46})`;
        ctx.fill();
        ctx.strokeStyle = `hsla(${(s.hue + 40) % 360}, ${sat}%, ${isDark ? 78 : 38}%, ${isDark ? 0.5 : 0.38})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        // Connect cursor to nearby shards & shards to each other for a geometric lattice
        if (pointer.active) {
          const dx = pointer.x - s.x;
          const dy = pointer.y - s.y;
          const distToPointer = Math.hypot(dx, dy);
          if (distToPointer < 195) {
            const lineGrad = ctx.createLinearGradient(s.x, s.y, pointer.x, pointer.y);
            lineGrad.addColorStop(
              0,
              `hsla(${s.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${(1 - distToPointer / 195) * (isDark ? 0.55 : 0.42)})`
            );
            lineGrad.addColorStop(
              1,
              `hsla(${pointer.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${(1 - distToPointer / 195) * (isDark ? 0.35 : 0.28)})`
            );
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = lineGrad;
            ctx.lineWidth = 1.15;
            ctx.stroke();

            for (let j = i + 1; j < shards.length; j++) {
              const other = shards[j]!;
              const sdx = other.x - s.x;
              const sdy = other.y - s.y;
              const sDist = Math.hypot(sdx, sdy);
              if (sDist < 125) {
                ctx.beginPath();
                ctx.moveTo(s.x, s.y);
                ctx.lineTo(other.x, other.y);
                ctx.strokeStyle = `hsla(${((s.hue + other.hue) * 0.5).toFixed(0)}, ${sat}%, ${prismLight}%, ${(1 - sDist / 125) * (isDark ? 0.28 : 0.22)})`;
                ctx.lineWidth = 0.85;
                ctx.stroke();
              }
            }
          }
        }
      }

      // 3. Tapered dual-layer rainbow aurora ribbon trail following the cursor
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i]!.alpha *= 0.9;
        if (trail[i]!.alpha < 0.03) {
          trail.splice(i, 1);
        }
      }
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1]!;
          const curr = trail[i]!;
          const progress = i / trail.length;

          // Outer spectral aurora ribbon
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `hsla(${curr.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${curr.alpha * progress * (isDark ? 0.45 : 0.36)})`;
          ctx.lineWidth = 3 + progress * 9;
          ctx.lineCap = 'butt';
          ctx.stroke();

          // Sharp core prism filament
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.strokeStyle = `hsla(${(curr.hue + 24) % 360}, 95%, ${isDark ? 76 : 44}%, ${curr.alpha * progress * (isDark ? 0.92 : 0.8)})`;
          ctx.lineWidth = 0.8 + progress * 2.2;
          ctx.stroke();
        }
      }

      // 4. Angled prismatic needle glints (zero circles)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]!;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.96;
        sp.vy *= 0.96;
        sp.alpha *= 0.92;
        if (sp.alpha <= 0.03) {
          sparks.splice(i, 1);
          continue;
        }
        const angle = Math.atan2(sp.vy, sp.vx);
        drawDiamond(ctx, sp.x, sp.y, sp.width, sp.length * 0.5, angle + Math.PI / 2);
        ctx.fillStyle = `hsla(${sp.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${sp.alpha})`;
        ctx.fill();
      }

      // 5. Expanding rotating star/diamond click pulses (zero circles)
      for (let i = pulses.length - 1; i >= 0; i--) {
        const p = pulses[i]!;
        p.size += 3.6;
        p.angle += p.spin;
        p.alpha *= 0.925;
        if (p.alpha <= 0.02 || p.size >= p.maxSize) {
          pulses.splice(i, 1);
          continue;
        }
        if (p.points === 8) {
          drawFourPointStar(ctx, p.x, p.y, p.size, p.size * 0.52, p.angle);
        } else {
          drawDiamond(ctx, p.x, p.y, p.size, p.size, p.angle);
        }
        ctx.strokeStyle = `hsla(${p.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${p.alpha})`;
        ctx.lineWidth = p.lineWidth;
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
        <div className="prism-blob-c absolute -bottom-32 left-1/3 h-[31rem] w-[31rem] bg-gradient-to-tr from-emerald-400/22 via-sky-400/22 to-pink-400/20 blur-[125px] dark:from-emerald-500/20 dark:via-sky-500/20 dark:to-pink-500/20" />

        {/* Sweeping rainbow ribbon */}
        <div
          className="prism-sweep absolute top-1/4 -left-1/4 h-52 w-[150%] blur-[85px]"
          style={{
            background:
              'linear-gradient(90deg, rgba(244,63,94,0.15), rgba(245,158,11,0.15), rgba(16,185,129,0.15), rgba(6,182,212,0.15), rgba(139,92,246,0.16), rgba(236,72,153,0.15))',
          }}
        />

        {/* Crisp prismatic coordinate + diagonal mesh */}
        <div
          className={`absolute inset-0 ${isDark ? 'prism-grid-dark opacity-45' : 'prism-grid-light opacity-55'}`}
        />

        {/* Flowing rainbow waves, prism shards, constellation web, comet ribbon & star pulses */}
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

        {/* Crossed elliptical aurora cursor beam (zero circular spotlight) */}
        <div ref={spotlightRef} className="absolute inset-0 transition-opacity duration-300" />
      </div>

      {/* Geometric 4-corner prismatic bracket reticle + 4-point star glint (zero circles) */}
      <div
        ref={cursorFrameRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-11 w-11 items-center justify-center transition-opacity duration-200 md:flex"
        style={{ opacity: 0 }}
      >
        <svg viewBox="0 0 44 44" className="h-full w-full overflow-visible">
          <defs>
            <linearGradient id="prowiderPrismStroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="22%" stopColor="#f59e0b" />
              <stop offset="45%" stopColor="#10b981" />
              <stop offset="68%" stopColor="#06b6d4" />
              <stop offset="85%" stopColor="#6366f1" />
              <stop offset="100%" stopColor="#ec4899" />
            </linearGradient>
          </defs>
          <path
            d="M4 13 L4 4 L13 4 M31 4 L40 4 L40 13 M40 31 L40 40 L31 40 M13 40 L4 40 L4 31"
            fill="none"
            stroke="url(#prowiderPrismStroke)"
            strokeWidth="2.2"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
        </svg>
      </div>

      <div
        ref={cursorStarRef}
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 z-50 hidden h-4 w-4 transition-opacity duration-200 md:block"
        style={{ opacity: 0 }}
      >
        <svg viewBox="0 0 24 24" className="h-full w-full">
          <path
            d="M12 1 L14.7 9.3 L23 12 L14.7 14.7 L12 23 L9.3 14.7 L1 12 L9.3 9.3 Z"
            fill="currentColor"
          />
        </svg>
      </div>
    </>
  );
}
