import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { LayoutGroup, motion, useReducedMotion, type Transition } from 'motion/react';
import { cn } from './ui';

// Spring used when the highlight moves between tabs.
const spring: Transition = { type: 'spring', bounce: 0.2, duration: 0.3 };

export type TabItem<T extends string> = { value: T; label: ReactNode };

/**
 * Segmented tabs whose highlight slides from tab to tab: a soft background follows
 * the hovered (or keyboard-focused) tab, and the selected tab's block glides to the newly selected tab.
 */
export function AnimatedTabs<T extends string>({ items, value, onChange, label, className }: {
  items: readonly TabItem<T>[]; value: T; onChange: (value: T) => void; label: string; className?: string;
}) {
  const [hovered, setHovered] = useState<T | null>(null);
  const reduceMotion = useReducedMotion();
  const transition: Transition = reduceMotion ? { duration: 0 } : spring;
  const group = useId();
  return (
    <LayoutGroup id={group}>
      <div className={cn('segmented animated-tabs', className)} role="group" aria-label={label} onMouseLeave={() => setHovered(null)}>
        {items.map(item => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              className={selected ? 'active' : ''}
              aria-pressed={selected}
              onClick={() => onChange(item.value)}
              onMouseEnter={() => setHovered(item.value)}
              onFocus={() => setHovered(item.value)}
              onBlur={() => setHovered(null)}
            >
              {hovered === item.value && !selected && <motion.span layoutId="tab-hover" className="tab-hover" transition={transition} aria-hidden="true" />}
              {selected && <motion.span layoutId="tab-active" className="tab-active" transition={transition} aria-hidden="true" />}
              <span className="tab-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
