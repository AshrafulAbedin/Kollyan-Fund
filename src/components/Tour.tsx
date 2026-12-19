import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, ArrowRight, MousePointerClick, X } from 'lucide-react';
import { useStore } from '../lib/store';
import { Button } from './ui';

export type TourStep = {
  id: string;
  title: string;
  text: string;
  icon?: LucideIcon;
  /** Value of the `data-tour` attribute to spotlight. Without one, the card sits in the middle of the screen. */
  target?: string;
  /** When set, the user advances by clicking the spotlighted element itself; this is the instruction shown. */
  action?: string;
  /** The target lives in the sidebar, which is off-canvas on small screens. */
  sidebar?: boolean;
  celebrate?: boolean;
};
type Rect = { x: number; y: number; w: number; h: number };
type Layout = { hole: Rect | null; vw: number; vh: number; cardHeight: number };

const PAD = 6, GAP = 16, EDGE = 12;
const findTarget = (step: TourStep) => step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;

/** Places the card beside the spotlight (right, below, above, then left), always inside the viewport. */
function placeCard({ hole, vw, vh, cardHeight: h }: Layout) {
  const w = Math.min(360, vw - EDGE * 2);
  const clampX = (x: number) => Math.min(Math.max(EDGE, x), vw - w - EDGE);
  const clampY = (y: number) => Math.min(Math.max(EDGE, y), vh - h - EDGE);
  if (!hole) return { left: (vw - w) / 2, top: clampY((vh - h) / 2), width: w };
  const midX = clampX(hole.x + hole.w / 2 - w / 2), midY = clampY(hole.y + hole.h / 2 - h / 2);
  if (vw > 760 && hole.x + hole.w + GAP + w + EDGE <= vw) return { left: hole.x + hole.w + GAP, top: midY, width: w };
  if (hole.y + hole.h + GAP + h + EDGE <= vh) return { left: midX, top: hole.y + hole.h + GAP, width: w };
  if (hole.y - GAP - h >= EDGE) return { left: midX, top: hole.y - GAP - h, width: w };
  if (hole.x - GAP - w >= EDGE) return { left: hole.x - GAP - w, top: midY, width: w };
  return { left: (vw - w) / 2, top: vh - h - EDGE, width: w };
}

/** Spotlight walkthrough over the live app. Steps with an `action` wait for the user to click the real control. */
export function Tour({ steps, onClose, onStep }: { steps: TourStep[]; onClose: (completed: boolean) => void; onStep?: (step: TourStep) => void }) {
  const { t } = useStore();
  const [index, setIndex] = useState(0);
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const [layout, setLayout] = useState<Layout>({ hole: null, vw: innerWidth, vh: innerHeight, cardHeight: 260 });
  const card = useRef<HTMLDivElement>(null);
  const advance = () => { if (last) onClose(true); else setIndex(i => Math.min(i + 1, steps.length - 1)); };
  const back = () => setIndex(i => Math.max(0, i - 1));
  // Latest callbacks for listeners registered once per step.
  const latest = useRef({ advance, onClose, onStep }); latest.current = { advance, onClose, onStep };

  useLayoutEffect(() => { latest.current.onStep?.(step); }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    card.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => findTarget(step)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 220);
    return () => clearTimeout(timer);
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow the target every frame: the sidebar slides in on phones, pages reflow and the window resizes.
  useEffect(() => {
    let frame = 0, previous = '';
    const measure = () => {
      const box = findTarget(step)?.getBoundingClientRect();
      const hole = box && box.width > 0 && box.height > 0 ? { x: box.left - PAD, y: box.top - PAD, w: box.width + PAD * 2, h: box.height + PAD * 2 } : null;
      const next: Layout = { hole, vw: innerWidth, vh: innerHeight, cardHeight: card.current?.offsetHeight || 260 };
      const key = JSON.stringify(next);
      if (key !== previous) { previous = key; setLayout(next); }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [step.target]); // eslint-disable-line react-hooks/exhaustive-deps

  // On action steps, a click on the real control (which still does its normal job) moves the tour on.
  useEffect(() => {
    if (!step.action) return;
    const onClick = (event: MouseEvent) => { const target = findTarget(step); if (target && event.target instanceof Node && target.contains(event.target)) setTimeout(() => latest.current.advance(), 0); };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current.onClose(false);
      else if (event.key === 'ArrowRight' && !step.action) latest.current.advance();
      else if (event.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { hole, vw, vh } = layout;
  const spotlight = step.target ? hole : null;
  const position = placeCard({ ...layout, hole: spotlight });
  const Icon = step.icon;
  return createPortal(<MotionConfig reducedMotion="user"><div className="tour-root">
    {spotlight ? <>
      <div className="tour-shade" style={{ left: 0, top: 0, width: vw, height: Math.max(0, spotlight.y) }}/>
      <div className="tour-shade" style={{ left: 0, top: spotlight.y + spotlight.h, width: vw, height: Math.max(0, vh - spotlight.y - spotlight.h) }}/>
      <div className="tour-shade" style={{ left: 0, top: spotlight.y, width: Math.max(0, spotlight.x), height: spotlight.h }}/>
      <div className="tour-shade" style={{ left: spotlight.x + spotlight.w, top: spotlight.y, width: Math.max(0, vw - spotlight.x - spotlight.w), height: spotlight.h }}/>
      <div className={`tour-ring ${step.action ? 'tour-ring-action' : ''}`} style={{ left: spotlight.x, top: spotlight.y, width: spotlight.w, height: spotlight.h }}>
        {step.action && <span className="tour-tap"><MousePointerClick size={13}/>{t('Click', 'ক্লিক')}</span>}
      </div>
      {/* Look-only steps keep the highlighted control inert so a stray click can't open menus under the tour. */}
      {!step.action && <div className="tour-block" style={{ left: spotlight.x, top: spotlight.y, width: spotlight.w, height: spotlight.h }}/>}
    </> : <div className="tour-shade tour-shade-full"/>}
    <div ref={card} className={`tour-card ${step.celebrate ? 'tour-card-celebrate' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" tabIndex={-1} style={position}>
      {step.celebrate && <span className="tour-confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={`${step.id}-${i}`} style={{ '--i': i } as CSSProperties}/>)}</span>}
      <div className="tour-card-top">
        <span className="tour-count">{t(`Step ${index + 1} of ${steps.length}`, `ধাপ ${index + 1} / ${steps.length}`)}</span>
        {!last && <button className="tour-skip" onClick={() => onClose(false)}>{t('Skip tour', 'পরিচিতি বাদ দিন')}<X size={14}/></button>}
      </div>
      <div className="tour-progress" aria-hidden="true">{steps.map((s, i) => <span key={s.id} className={i <= index ? 'is-on' : ''}/>)}</div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={step.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: .18 }}>
          <div className="tour-heading">{Icon && <span className="tour-icon"><Icon size={20}/></span>}<h2 id="tour-title">{step.title}</h2></div>
          <p id="tour-text" className="tour-text">{step.text}</p>
          {step.action && spotlight && <p className="tour-try"><MousePointerClick size={16}/>{step.action}</p>}
        </motion.div>
      </AnimatePresence>
      <div className="tour-actions">
        {index === 0 ? <Button variant="ghost" onClick={() => onClose(false)}>{t('Maybe later', 'পরে দেখব')}</Button> : !last && <Button variant="ghost" onClick={back}><ArrowLeft size={16}/>{t('Back', 'পেছনে')}</Button>}
        {step.action && spotlight
          ? <Button variant="secondary" onClick={() => findTarget(step)?.click()}>{t('Open it for me', 'আমার হয়ে খুলুন')}</Button>
          : <Button onClick={advance}>{index === 0 ? t('Show me around', 'ঘুরিয়ে দেখান') : last ? t('Start using the fund', 'তহবিল ব্যবহার শুরু করুন') : t('Next', 'পরের ধাপ')}<ArrowRight size={16}/></Button>}
      </div>
    </div>
  </div></MotionConfig>, document.body);
}
