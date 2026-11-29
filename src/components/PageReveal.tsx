import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { AsciiReveal } from 'ascii-reveal';
import type { AsciiRevealHandle, AsciiRevealProps, Origin, PresetName } from 'ascii-reveal';

export const canUseAsciiReveal = () =>
  typeof window !== 'undefined' &&
  typeof ResizeObserver !== 'undefined' &&
  typeof IntersectionObserver !== 'undefined' &&
  typeof Range !== 'undefined' &&
  'getBoundingClientRect' in Range.prototype &&
  !/jsdom/i.test(navigator.userAgent);

export function SafeAsciiReveal({ children, className, preset = 'decode', duration = 'fast', origin = 'top-left' }: AsciiRevealProps) {
  if (!canUseAsciiReveal()) {
    return <div className={className}>{children}</div>;
  }
  return <AsciiReveal preset={preset} duration={duration} origin={origin} className={className}>{children}</AsciiReveal>;
}

type RevealContextValue = {
  replay: (within?: HTMLElement | null, origin?: Origin, preset?: PresetName) => void;
};

const RevealContext = createContext<RevealContextValue>({ replay: () => {} });
export const usePageReveal = () => useContext(RevealContext);

const SURFACE_SELECTOR = '.balance-card, .stat-card, .panel, .family-card, .asset-card, .group-card, .prayer-card';
const DIGITS_SELECTOR = '.balance-number, .stat-number, .amount, .family-total strong, .report-totals strong, .calculation strong, .prayer-time, .qibla-details strong';
const FADE_SELECTOR = '.soft-badge, .status, .advance-pill, .private-label, .family-dots, .progress-track, .prayer-progress, .bar-chart';
const SKIP_SELECTOR = 'button, .button, .icon-button, .text-button, input, select, textarea, .month-picker, .contributions-controls, .segmented, .toolbar, .report-controls';

export function annotateAsciiTree(root: HTMLElement | null) {
  if (!root) return;
  for (const el of root.querySelectorAll<HTMLElement>(SURFACE_SELECTOR)) {
    if (!el.hasAttribute('data-ascii')) el.setAttribute('data-ascii', 'surface');
  }
  for (const el of root.querySelectorAll<HTMLElement>(DIGITS_SELECTOR)) {
    if (!el.hasAttribute('data-ascii-digits')) el.setAttribute('data-ascii-digits', '');
  }
  for (const el of root.querySelectorAll<HTMLElement>(FADE_SELECTOR)) {
    if (!el.hasAttribute('data-ascii')) el.setAttribute('data-ascii', 'fade');
  }
  for (const el of root.querySelectorAll<HTMLElement>(SKIP_SELECTOR)) {
    if (!el.hasAttribute('data-ascii')) el.setAttribute('data-ascii', 'skip');
  }
}

function AsciiTreeAnnotator({ children }: { children?: ReactNode }) {
  const markerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = markerRef.current?.closest('main') as HTMLElement | null;
    annotateAsciiTree(root);
  });
  return <><span ref={markerRef} style={{ display: 'none' }} aria-hidden="true" />{children}</>;
}

/**
 * Wraps the active page in AsciiReveal with surface dot-fields, corner frames,
 * digit-only currency scrambling, and interactive replay support.
 */
export function PageReveal({ children, ...props }: HTMLAttributes<HTMLElement>) {
  const handleRef = useRef<AsciiRevealHandle>(null);
  const supported = canUseAsciiReveal();

  const replay = useCallback((within?: HTMLElement | null, origin: Origin = 'center', preset: PresetName = 'decode') => {
    const root = within || handleRef.current?.element;
    if (!root || !handleRef.current) return;
    annotateAsciiTree(root);
    void handleRef.current.reveal({ within: root, origin, preset, duration: 'fast' });
  }, []);

  if (!supported) {
    return <RevealContext.Provider value={{ replay }}><main {...props}>{children}</main></RevealContext.Provider>;
  }

  return (
    <RevealContext.Provider value={{ replay }}>
      <AsciiReveal ref={handleRef} as="main" preset="decode" duration="fast" origin="top-left" {...props}>
        <AsciiTreeAnnotator>{children}</AsciiTreeAnnotator>
      </AsciiReveal>
    </RevealContext.Provider>
  );
}
