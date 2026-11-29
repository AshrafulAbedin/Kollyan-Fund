import { useEffect, useRef } from 'react';
import { canUseAsciiReveal } from './PageReveal';

const RAMP = ' .·:-=+*';
const CELL = 16;

/**
 * Drifting ASCII glyph field adapted from quanhoangindex/ascii-reveal.
 * Slow interfering sine waves form soft bands across the background,
 * pausing automatically while an AsciiReveal wave is active.
 */
export function AsciiBackdrop({ dark }: { dark: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !canUseAsciiReveal()) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try { ctx = cv.getContext('2d'); } catch { ctx = null; }
    if (!ctx) return;

    const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, color = '#7b847f';
    const t0 = performance.now();
    let busy = false;

    const onReveal = (e: Event) => {
      busy = !!(e as CustomEvent<{ active: boolean }>).detail?.active;
    };
    document.addEventListener('asciireveal', onReveal);

    const readColor = () => {
      color = getComputedStyle(document.documentElement).getPropertyValue('--ascii-backdrop-glyph').trim() || '#7b847f';
    };

    function draw(now: number) {
      if (!ctx) return;
      const t = (now - t0) * (reduced ? 0 : 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.font = `${Math.round(CELL * 0.8)}px "Geist Mono", ui-monospace, Menlo, Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      const cw = CELL * 0.62 * 1.4;
      const cols = Math.ceil(W / cw) + 1;
      const rows = Math.ceil(H / CELL) + 1;
      for (let gy = 0; gy < rows; gy++) {
        const y = gy * CELL;
        for (let gx = 0; gx < cols; gx++) {
          const x = gx * cw;
          const v =
            Math.sin(x * 0.006 + y * 0.004 + t * 0.00022) +
            Math.sin(x * 0.011 - y * 0.007 - t * 0.00017) * 0.6 +
            Math.sin(y * 0.013 + t * 0.00013) * 0.4;
          const k = (v - 0.55) / 1.45;
          if (k <= 0) continue;
          const idx = Math.min(RAMP.length - 1, 1 + Math.floor(k * (RAMP.length - 1)));
          ctx.globalAlpha = 0.14 + 0.42 * k;
          ctx.fillText(RAMP[idx], x, y);
        }
      }
      ctx.globalAlpha = 1;
    }

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      readColor();
      draw(performance.now());
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || busy || now - last < 66) return;
      last = now;
      draw(now);
    };

    resize();
    window.addEventListener('resize', resize);
    if (!reduced) raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('asciireveal', onReveal);
    };
  }, [dark]);

  return <canvas ref={ref} className="ascii-backdrop no-print" aria-hidden="true" />;
}
