import { useEffect, useRef } from 'react';
import { speedBlurBridge } from './SpeedBlurOverlay';

// Lightweight 60 FPS Radial Peripheral Motion-Blur Streak Canvas Overlay
// Zero CSS backdrop-filter, zero WebGL render-target blur passes!
// Center 55% stays razor-sharp while outer 45% radiates crisp white-cyan warp streaks proportional to speedIntensity.
export function SpeedBlurHud() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let alive = true;
    const streakCount = 42;
    const seeds = Array.from({ length: streakCount }, (_, i) => ({
      angle: (i / streakCount) * Math.PI * 2 + ((i * 73) % 19) * 0.014,
      phase: (i * 0.37) % 1,
      speed: 1.4 + ((i * 13) % 11) * 0.14,
      width: 1.0 + ((i * 7) % 4) * 0.65,
      cyan: i % 3 === 0,
    }));

    const resize = () => {
      canvas.width = Math.min(1280, Math.max(320, Math.floor(window.innerWidth * 0.75)));
      canvas.height = Math.min(720, Math.max(180, Math.floor(window.innerHeight * 0.75)));
    };
    resize();
    window.addEventListener('resize', resize);

    let lastTs = performance.now();
    const render = (now: number) => {
      if (!alive) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const intensity = speedBlurBridge.intensity;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (intensity > 0.03) {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const diag = Math.hypot(cx, cy);
        const clearInnerR = diag * (0.58 - intensity * 0.11); // center 55%+ stays crystal sharp!

        // Soft peripheral darkening vignette ring
        const grad = ctx.createRadialGradient(cx, cy, clearInnerR * 0.85, cx, cy, diag * 1.02);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, speedBlurBridge.boostActive
          ? `rgba(8, 36, 64, ${(0.34 * intensity).toFixed(3)})`
          : `rgba(6, 12, 22, ${(0.28 * intensity).toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Radial speed streaks zooming outward
        ctx.lineCap = 'round';
        for (let i = 0; i < streakCount; i++) {
          const st = seeds[i];
          st.phase = (st.phase + dt * st.speed * (0.65 + intensity * 1.45)) % 1;
          const r0 = clearInnerR + st.phase * (diag - clearInnerR) * 0.45;
          const len = (24 + intensity * 95) * (0.55 + st.phase * 0.65);
          const r1 = r0 + len;
          const ca = Math.cos(st.angle);
          const sa = Math.sin(st.angle);
          const alpha = intensity * (st.cyan ? 0.52 : 0.36) * Math.sin(st.phase * Math.PI);
          if (alpha < 0.02) continue;

          ctx.strokeStyle = st.cyan
            ? `rgba(125, 238, 255, ${alpha.toFixed(3)})`
            : `rgba(241, 245, 249, ${alpha.toFixed(3)})`;
          ctx.lineWidth = st.width * (0.7 + intensity * 0.85);
          ctx.beginPath();
          ctx.moveTo(cx + ca * r0, cy + sa * r0);
          ctx.lineTo(cx + ca * r1, cy + sa * r1);
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-20"
    />
  );
}
