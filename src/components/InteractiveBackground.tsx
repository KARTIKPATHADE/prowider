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

  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const auroraParallaxRef = useRef<HTMLDivElement | null>(null);
  const meshParallaxRef = useRef<HTMLDivElement | null>(null);
  const auroraFollowerRef = useRef<HTMLDivElement | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const cursorStarRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const bgCanvas = bgCanvasRef.current;
    const fgCanvas = fgCanvasRef.current;
    if (!bgCanvas || !fgCanvas) return;
    const bgCtx = bgCanvas.getContext('2d');
    const fgCtx = fgCanvas.getContext('2d');
    if (!bgCtx || !fgCtx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pointer = {
      targetX: width * 0.5,
      targetY: height * 0.42,
      lastX: width * 0.5,
      lastY: height * 0.42,
      x: width * 0.5,
      y: height * 0.42,
      auraX: width * 0.5,
      auraY: height * 0.42,
      vx: 0,
      vy: 0,
      hue: 195,
      active: false,
      hoveringInteractive: false,
    };

    let shards: PrismShard[] = [];
    const trail: TrailPoint[] = [];
    const sparks: SparkNeedle[] = [];
    const pulses: PolygonPulse[] = [];

    function initShards() {
      const count = prefersReducedMotion ? 16 : width < 768 ? 30 : 54;
      shards = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * (prefersReducedMotion ? 0.08 : 0.6),
        vy: (Math.random() - 0.5) * (prefersReducedMotion ? 0.08 : 0.6),
        size: 3.5 + Math.random() * 5.8,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.02,
        hue: (idx * (360 / count)) % 360,
        phase: Math.random() * Math.PI * 2,
        driftSpeed: 0.6 + Math.random() * 1.15,
        kind: idx % 3 === 0 ? 'star' : 'diamond',
      }));
    }

    function sizeCanvas(el: HTMLCanvasElement, context: CanvasRenderingContext2D) {
      el.width = Math.floor(width * dpr);
      el.height = Math.floor(height * dpr);
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function resize() {
      if (!bgCanvas || !fgCanvas || !bgCtx || !fgCtx) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      sizeCanvas(bgCanvas, bgCtx);
      sizeCanvas(fgCanvas, fgCtx);
      if (shards.length === 0) {
        initShards();
      }
    }

    resize();

    function handlePointerMove(e: PointerEvent) {
      const dx = e.clientX - pointer.lastX;
      const dy = e.clientY - pointer.lastY;
      const speed = Math.min(Math.hypot(dx, dy), 58);
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.vx = dx;
      pointer.vy = dy;
      pointer.active = e.pointerType !== 'touch';
      pointer.hoveringInteractive =
        e.target instanceof Element &&
        Boolean(e.target.closest('a, button, input, select, textarea, label'));

      if (!prefersReducedMotion && pointer.active) {
        pointer.hue = (pointer.hue + Math.max(2, speed * 0.6)) % 360;
        trail.push({
          x: e.clientX,
          y: e.clientY,
          hue: pointer.hue,
          alpha: 0.96,
          speed,
        });
        if (trail.length > 48) {
          trail.shift();
        }

        // Directional rainbow needle sparks streaming along pointer velocity
        if (speed > 2.5 && sparks.length < 90) {
          const emitCount = speed > 18 ? 3 : speed > 9 ? 2 : 1;
          for (let i = 0; i < emitCount; i++) {
            const spreadAngle = Math.atan2(dy, dx) + Math.PI + (Math.random() - 0.5) * 1.45;
            const boost = 1 + Math.random() * 2;
            sparks.push({
              x: e.clientX + (Math.random() - 0.5) * 8,
              y: e.clientY + (Math.random() - 0.5) * 8,
              vx: Math.cos(spreadAngle) * boost,
              vy: Math.sin(spreadAngle) * boost,
              length: 6 + Math.random() * 10,
              width: 1.4 + Math.random() * 1.4,
              hue: (pointer.hue + Math.random() * 95) % 360,
              alpha: 0.94,
            });
          }
        }
      }
    }

    function handlePointerDown(e: PointerEvent) {
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = e.pointerType !== 'touch';
      if (prefersReducedMotion) return;

      const baseHue = pointer.hue;
      for (let i = 0; i < 3; i++) {
        pulses.push({
          x: e.clientX,
          y: e.clientY,
          size: 10 + i * 7,
          maxSize: 115 + i * 32,
          angle: i * (Math.PI / 4),
          spin: (i % 2 === 0 ? 1 : -1) * (0.018 + i * 0.006),
          hue: (baseHue + i * 65) % 360,
          alpha: 0.8 - i * 0.14,
          lineWidth: 2 - i * 0.3,
          points: i === 1 ? 8 : 4,
        });
      }

      for (let i = 0; i < 16 && sparks.length < 105; i++) {
        const angle = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
        const speed = 2.2 + Math.random() * 3.3;
        sparks.push({
          x: e.clientX,
          y: e.clientY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          length: 8 + Math.random() * 10,
          width: 1.6 + Math.random() * 1.4,
          hue: (baseHue + i * 24) % 360,
          alpha: 0.96,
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
      if (!bgCtx || !fgCtx) return;
      const isDark = themeRef.current === 'dark';
      const t = now * 0.0012;
      const sat = isDark ? 92 : 85;
      const prismLight = isDark ? 65 : 46;

      if (!prefersReducedMotion) {
        pointer.hue = (pointer.hue + 0.5) % 360;
      }

      // Responsive follower speeds: tight pointer spring + silky lagging aurora cloud
      pointer.x += (pointer.targetX - pointer.x) * 0.22;
      pointer.y += (pointer.targetY - pointer.y) * 0.22;
      pointer.auraX += (pointer.targetX - pointer.auraX) * 0.075;
      pointer.auraY += (pointer.targetY - pointer.auraY) * 0.075;

      const normX = pointer.x / Math.max(width, 1) - 0.5;
      const normY = pointer.y / Math.max(height, 1) - 0.5;

      if (!prefersReducedMotion && auroraParallaxRef.current) {
        auroraParallaxRef.current.style.transform = `translate3d(${(-normX * 42).toFixed(1)}px, ${(-normY * 32).toFixed(1)}px, 0)`;
      }

      if (!prefersReducedMotion && meshParallaxRef.current) {
        meshParallaxRef.current.style.transform = `translate3d(${(normX * 26).toFixed(1)}px, ${(normY * 22).toFixed(1)}px, 0) scale(1.05)`;
      }

      // Full-spectrum aurora nebula cloud smoothly gliding after cursor
      if (auroraFollowerRef.current) {
        const ax = `${pointer.auraX.toFixed(1)}px`;
        const ay = `${pointer.auraY.toFixed(1)}px`;
        const ax2 = `${(pointer.auraX + Math.sin(t) * 55).toFixed(1)}px`;
        const ay2 = `${(pointer.auraY + Math.cos(t) * 40).toFixed(1)}px`;
        const hA = pointer.hue;
        const hB = (pointer.hue + 110) % 360;
        const hC = (pointer.hue + 225) % 360;
        auroraFollowerRef.current.style.opacity = pointer.active ? '1' : '0.7';
        auroraFollowerRef.current.style.background = isDark
          ? [
              `radial-gradient(640px 360px at ${ax} ${ay}, hsla(${hA.toFixed(0)}, 92%, 58%, 0.24), hsla(${hB.toFixed(0)}, 90%, 58%, 0.12) 48%, transparent 78%)`,
              `radial-gradient(460px 520px at ${ax2} ${ay2}, hsla(${hC.toFixed(0)}, 90%, 60%, 0.16), transparent 76%)`,
            ].join(', ')
          : [
              `radial-gradient(640px 360px at ${ax} ${ay}, hsla(${hA.toFixed(0)}, 86%, 54%, 0.22), hsla(${hB.toFixed(0)}, 84%, 52%, 0.12) 48%, transparent 78%)`,
              `radial-gradient(460px 520px at ${ax2} ${ay2}, hsla(${hC.toFixed(0)}, 85%, 52%, 0.16), transparent 76%)`,
            ].join(', ');
      }

      // Tight crossed elliptical pointer beam locked closer to cursor
      if (spotlightRef.current) {
        const h1 = (pointer.hue + 30) % 360;
        const h2 = (pointer.hue + 145) % 360;
        const h3 = (pointer.hue + 260) % 360;
        const px = `${pointer.x.toFixed(1)}px`;
        const py = `${pointer.y.toFixed(1)}px`;
        spotlightRef.current.style.opacity = pointer.active ? '1' : '0.5';
        spotlightRef.current.style.background = isDark
          ? [
              `radial-gradient(760px 150px at ${px} ${py}, hsla(${h1.toFixed(0)}, 94%, 64%, 0.2), hsla(${h2.toFixed(0)}, 90%, 60%, 0.09) 46%, transparent 78%)`,
              `radial-gradient(170px 500px at ${px} ${py}, hsla(${h3.toFixed(0)}, 90%, 64%, 0.16), transparent 76%)`,
            ].join(', ')
          : [
              `radial-gradient(760px 150px at ${px} ${py}, hsla(${h1.toFixed(0)}, 86%, 50%, 0.18), hsla(${h2.toFixed(0)}, 82%, 48%, 0.09) 46%, transparent 78%)`,
              `radial-gradient(170px 500px at ${px} ${py}, hsla(${h3.toFixed(0)}, 85%, 50%, 0.14), transparent 76%)`,
            ].join(', ');
      }

      if (cursorStarRef.current) {
        if (pointer.active && !prefersReducedMotion) {
          const starSpin = pointer.hoveringInteractive ? 45 : -(t * 42) % 360;
          const starScale = pointer.hoveringInteractive ? 1.4 : 1.05;
          cursorStarRef.current.style.opacity = '1';
          cursorStarRef.current.style.color = `hsl(${pointer.hue.toFixed(0)}, ${sat}%, ${isDark ? 74 : 46}%)`;
          cursorStarRef.current.style.filter = `drop-shadow(0 0 10px hsla(${pointer.hue.toFixed(0)}, 96%, 58%, 0.9))`;
          cursorStarRef.current.style.transform = `translate3d(${pointer.targetX.toFixed(1)}px, ${pointer.targetY.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${starSpin.toFixed(1)}deg) scale(${starScale})`;
        } else {
          cursorStarRef.current.style.opacity = '0';
        }
      }

      bgCtx.clearRect(0, 0, width, height);
      fgCtx.clearRect(0, 0, width, height);

      // Background Canvas: Faceted prism shards swarming & linking magnetically toward cursor
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i]!;
        if (!prefersReducedMotion) {
          s.hue = (s.hue + 0.3) % 360;
          s.angle += s.spin;
          s.x += s.vx + Math.cos(t * s.driftSpeed + s.phase) * 0.25;
          s.y += s.vy + Math.sin(t * s.driftSpeed + s.phase) * 0.25;

          if (s.x < -30) s.x = width + 30;
          else if (s.x > width + 30) s.x = -30;
          if (s.y < -30) s.y = height + 30;
          else if (s.y > height + 30) s.y = -30;

          if (pointer.active) {
            const dx = pointer.x - s.x;
            const dy = pointer.y - s.y;
            const dist = Math.hypot(dx, dy);
            // Wide gravitational wake pulling nearby shards toward & swirling around cursor
            if (dist > 36 && dist < 360) {
              const pull = (1 - dist / 360) * 1.15;
              s.x += (dx / dist) * pull - (dy / dist) * 0.28 + pointer.vx * 0.018 * (1 - dist / 360);
              s.y += (dy / dist) * pull + (dx / dist) * 0.28 + pointer.vy * 0.018 * (1 - dist / 360);
            } else if (dist > 480 && i % 4 === 0) {
              // Gentle long-range drift on subset of shards so rich clusters stay near cursor
              s.x += (dx / dist) * 0.55;
              s.y += (dy / dist) * 0.55;
            }
          }
        }

        const pulseScale = 0.88 + 0.24 * Math.sin(t * 2.1 + s.phase);
        const radius = s.size * pulseScale;

        if (s.kind === 'star') {
          drawFourPointStar(bgCtx, s.x, s.y, radius * 1.45, radius * 0.4, s.angle);
        } else {
          drawDiamond(bgCtx, s.x, s.y, radius * 0.78, radius * 1.38, s.angle);
        }
        bgCtx.fillStyle = `hsla(${s.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${isDark ? 0.62 : 0.48})`;
        bgCtx.fill();
        bgCtx.strokeStyle = `hsla(${(s.hue + 40) % 360}, ${sat}%, ${isDark ? 78 : 38}%, ${isDark ? 0.55 : 0.4})`;
        bgCtx.lineWidth = 0.9;
        bgCtx.stroke();

        // Connect cursor to shards within 250px & interconnect neighboring shards
        if (pointer.active) {
          const dx = pointer.x - s.x;
          const dy = pointer.y - s.y;
          const distToPointer = Math.hypot(dx, dy);
          if (distToPointer < 250) {
            const strength = 1 - distToPointer / 250;
            const lineGrad = bgCtx.createLinearGradient(s.x, s.y, pointer.x, pointer.y);
            lineGrad.addColorStop(
              0,
              `hsla(${s.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${strength * (isDark ? 0.65 : 0.5)})`
            );
            lineGrad.addColorStop(
              1,
              `hsla(${pointer.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${strength * (isDark ? 0.44 : 0.34)})`
            );
            bgCtx.beginPath();
            bgCtx.moveTo(s.x, s.y);
            bgCtx.lineTo(pointer.x, pointer.y);
            bgCtx.strokeStyle = lineGrad;
            bgCtx.lineWidth = 1.25;
            bgCtx.stroke();

            for (let j = i + 1; j < shards.length; j++) {
              const other = shards[j]!;
              const sdx = other.x - s.x;
              const sdy = other.y - s.y;
              const sDist = Math.hypot(sdx, sdy);
              if (sDist < 150) {
                bgCtx.beginPath();
                bgCtx.moveTo(s.x, s.y);
                bgCtx.lineTo(other.x, other.y);
                bgCtx.strokeStyle = `hsla(${((s.hue + other.hue) * 0.5).toFixed(0)}, ${sat}%, ${prismLight}%, ${(1 - sDist / 150) * (isDark ? 0.34 : 0.26)})`;
                bgCtx.lineWidth = 0.9;
                bgCtx.stroke();
              }
            }
          }
        }
      }

      // Foreground Canvas (visible smoothly over all panels): Tapered rainbow comet ribbon
      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i]!.alpha *= 0.94;
        if (trail[i]!.alpha < 0.03) {
          trail.splice(i, 1);
        }
      }
      if (trail.length > 1) {
        for (let i = 1; i < trail.length; i++) {
          const prev = trail[i - 1]!;
          const curr = trail[i]!;
          const progress = i / trail.length;

          // Outer translucent aurora wake
          fgCtx.beginPath();
          fgCtx.moveTo(prev.x, prev.y);
          fgCtx.lineTo(curr.x, curr.y);
          fgCtx.strokeStyle = `hsla(${curr.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${curr.alpha * progress * (isDark ? 0.36 : 0.28)})`;
          fgCtx.lineWidth = 4 + progress * 11;
          fgCtx.lineCap = 'butt';
          fgCtx.stroke();

          // Crisp luminous prism core filament
          fgCtx.beginPath();
          fgCtx.moveTo(prev.x, prev.y);
          fgCtx.lineTo(curr.x, curr.y);
          fgCtx.strokeStyle = `hsla(${(curr.hue + 26) % 360}, 95%, ${isDark ? 76 : 44}%, ${curr.alpha * progress * (isDark ? 0.85 : 0.72)})`;
          fgCtx.lineWidth = 0.9 + progress * 2.4;
          fgCtx.stroke();
        }
      }

      // Angled prismatic needle sparks streaming off the cursor
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i]!;
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vx *= 0.96;
        sp.vy *= 0.96;
        sp.alpha *= 0.93;
        if (sp.alpha <= 0.03) {
          sparks.splice(i, 1);
          continue;
        }
        const angle = Math.atan2(sp.vy, sp.vx);
        drawDiamond(fgCtx, sp.x, sp.y, sp.width, sp.length * 0.5, angle + Math.PI / 2);
        fgCtx.fillStyle = `hsla(${sp.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${sp.alpha})`;
        fgCtx.fill();
      }

      // Expanding rotating star/diamond click shockwaves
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
          drawFourPointStar(fgCtx, p.x, p.y, p.size, p.size * 0.52, p.angle);
        } else {
          drawDiamond(fgCtx, p.x, p.y, p.size, p.size, p.angle);
        }
        fgCtx.strokeStyle = `hsla(${p.hue.toFixed(0)}, ${sat}%, ${prismLight}%, ${p.alpha})`;
        fgCtx.lineWidth = p.lineWidth;
        fgCtx.stroke();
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
        {/* Parallax full-spectrum morphing aurora wash */}
        <div ref={auroraParallaxRef} className="absolute inset-0">
          <div className="prism-blob-a absolute -top-36 -left-24 h-[34rem] w-[34rem] bg-gradient-to-br from-rose-400/25 via-amber-300/22 to-cyan-400/22 blur-[125px] dark:from-rose-500/22 dark:via-amber-400/18 dark:to-cyan-500/22" />
          <div className="prism-blob-b absolute top-1/4 -right-24 h-[33rem] w-[33rem] bg-gradient-to-bl from-fuchsia-400/22 via-indigo-400/22 to-emerald-400/20 blur-[130px] dark:from-fuchsia-500/22 dark:via-violet-600/24 dark:to-teal-400/18" />
          <div className="prism-blob-c absolute -bottom-32 left-1/3 h-[31rem] w-[31rem] bg-gradient-to-tr from-emerald-400/22 via-sky-400/22 to-pink-400/20 blur-[125px] dark:from-emerald-500/20 dark:via-sky-500/20 dark:to-pink-500/20" />

          <div
            className="prism-sweep absolute top-1/4 -left-1/4 h-52 w-[150%] blur-[85px]"
            style={{
              background:
                'linear-gradient(90deg, rgba(244,63,94,0.15), rgba(245,158,11,0.15), rgba(16,185,129,0.15), rgba(6,182,212,0.15), rgba(139,92,246,0.16), rgba(236,72,153,0.15))',
            }}
          />
        </div>

        {/* Parallax prismatic coordinate + diagonal mesh */}
        <div
          ref={meshParallaxRef}
          className={`absolute inset-0 ${isDark ? 'prism-grid-dark opacity-45' : 'prism-grid-light opacity-55'}`}
        />

        {/* Cursor-chasing full-spectrum aurora nebula cloud */}
        <div ref={auroraFollowerRef} className="absolute inset-0 transition-opacity duration-300" />

        {/* Prism shards + cursor constellation lattice */}
        <canvas ref={bgCanvasRef} className="absolute inset-0 h-full w-full" />

        {/* Crossed elliptical aurora cursor beam */}
        <div ref={spotlightRef} className="absolute inset-0 transition-opacity duration-300" />
      </div>

      {/* Lightweight overlay for cursor ribbon trail, sparks & starburst click pulses */}
      <canvas
        ref={fgCanvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-40 h-full w-full"
      />

      {/* 4-point prismatic star glint following exact cursor tip */}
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
