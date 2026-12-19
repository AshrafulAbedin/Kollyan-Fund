import { AsciiSkeleton } from 'ascii-reveal';
import * as Dialog from '@radix-ui/react-dialog';
import { X, Inbox } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { useStore } from '../lib/store';
import { canUseAsciiReveal } from './PageReveal';
export const cn = (...inputs: Parameters<typeof clsx>) => twMerge(clsx(inputs));
export function Button({ className, variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) { return <button className={cn('button', `button-${variant}`, className)} {...props} />; }
export function Modal({ title, description, children, onClose, wide, rectangular }: { title: string; description?: string; children: ReactNode; onClose: () => void; wide?: boolean; rectangular?: boolean }) {
  const { t } = useStore(); return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}><Dialog.Portal><Dialog.Overlay className="dialog-overlay"/><Dialog.Content className={cn('dialog-content', wide && 'dialog-wide', rectangular && 'dialog-rect')} aria-describedby={description ? 'dialog-description' : undefined}><div className="dialog-heading"><Dialog.Title>{title}</Dialog.Title><Dialog.Close asChild><button className="icon-button" aria-label={t('Close', 'বন্ধ করুন')}><X size={20}/></button></Dialog.Close></div>{description && <Dialog.Description id="dialog-description" className="muted">{description}</Dialog.Description>}{children}</Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) { return <label className="field"><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>; }
export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) { return <div className="empty-state"><span className="empty-icon"><Inbox size={24}/></span><h3>{title}</h3><p className="muted">{text}</p>{action}</div>; }
export function Loading() {
  const { t } = useStore();
  const animate = canUseAsciiReveal();
  return <div className="ascii-loading" role="status">
    <p className="sr-only">{t('Loading your fund…', 'আপনার তহবিল লোড হচ্ছে…')}</p>
    <div className="ascii-bento-skeleton" aria-hidden="true">
      <div className="stats-grid">
        {[1, 2, 3].map(i => <div key={i} className="panel stat-card ascii-skel-card">
          <AsciiSkeleton variant="dither" lines={1} widths={['48%']} seed={i * 7} animate={animate} />
          <AsciiSkeleton variant="dither" rows={3} width="72%" height={36} seed={i * 13} animate={animate} />
          <AsciiSkeleton variant="scan" lines={1} widths={['64%']} seed={i * 19} animate={animate} />
        </div>)}
      </div>
      <div className="panel ascii-skel-panel">
        <AsciiSkeleton variant="dither" lines={2} widths={['35%', '55%']} seed={31} animate={animate} />
        <div className="ascii-skel-rows">
          {[1, 2, 3, 4].map(r => <div key={r} className="ascii-skel-row">
            <AsciiSkeleton variant="dither" rows={2} width={32} height={32} circle seed={r * 41} animate={animate} />
            <div className="grow"><AsciiSkeleton variant="scan" lines={2} widths={['68%', '44%']} seed={r * 53} animate={animate} /></div>
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}
export function Status({ paid }: { paid: boolean }) { const { t } = useStore(); return <span className={cn('status', paid ? 'status-paid' : 'status-pending')}><span aria-hidden="true">{paid ? '✓' : '◷'}</span>{paid ? t('Paid', 'পরিশোধিত') : t('Pending', 'বকেয়া')}</span>; }
export { ErrorMessage } from './ErrorState';
