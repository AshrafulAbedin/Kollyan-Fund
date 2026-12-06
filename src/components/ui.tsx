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
export function ErrorMessage({ error }: { error: string }) {
  const { t } = useStore(); const known: Record<string, [string, string]> = {
    OVERDUE_FIRST: ['Clear earlier unpaid months before recording this payment.', 'এই অর্থ জমা দেওয়ার আগে আগের বকেয়া মাসগুলো পরিশোধ করুন।'],
    BEFORE_START: ['This month is before the family’s contribution start.', 'এই মাস পরিবারের চাঁদা শুরুর আগের।'],
    ADMIN_ONLY: ['Only a group admin can make this change.', 'শুধু গ্রুপ অ্যাডমিন এই পরিবর্তন করতে পারবেন।'],
    LIVE_ONLY: ['Connect a project to use this multi-user feature. Demo changes stay on this device.', 'একাধিক ব্যবহারকারীর জন্য প্রকল্প সংযুক্ত করুন। ডেমোর পরিবর্তন এই ডিভাইসে থাকে।'],
    FILE_TYPE: ['Choose a PDF, PNG, JPG, DOC or DOCX file. Gallery accepts PNG and JPG only.', 'PDF, PNG, JPG, DOC বা DOCX ফাইল বেছে নিন। গ্যালারিতে শুধু PNG ও JPG।'],
    FILE_SIZE: ['Choose a non-empty file smaller than 10 MB.', '১০ মেগাবাইটের কম একটি ফাইল বেছে নিন।'],
    DEMO_FILE_SIZE: ['Demo uploads are limited to 2 MB per file.', 'ডেমোতে প্রতি ফাইলের সীমা ২ মেগাবাইট।'],
    NOT_CONNECTED: ['The backend is not connected yet. Follow the setup guide in the project README.', 'ব্যাকএন্ড এখনো সংযুক্ত হয়নি। প্রকল্পের README অনুসরণ করুন।'],
    INVITE_INVALID: ['That code doesn’t work. It may be mistyped, expired or revoked. Ask your group admin for a new code.', 'কোডটি কাজ করছে না। এটি ভুল লেখা, মেয়াদোত্তীর্ণ বা বাতিল হতে পারে। গ্রুপ অ্যাডমিনের কাছে নতুন কোড চান।'],
    INVALID_EXPIRY: ['Choose 1 hour, 24 hours or 7 days for the code.', 'কোডের মেয়াদ ১ ঘণ্টা, ২৪ ঘণ্টা বা ৭ দিন বেছে নিন।'],
    CLIPBOARD_UNAVAILABLE: ['Copying isn’t available here. Select the code and copy it manually.', 'এখানে কপি করা যাচ্ছে না। কোডটি নির্বাচন করে নিজে কপি করুন।'],
    ANNUAL_LOCKED: ['Annual reports unlock after the year ends and all required payments are complete.', 'বছর শেষ ও সব প্রয়োজনীয় চাঁদা পরিশোধ হলে বার্ষিক প্রতিবেদন খোলা হবে।'],
    LAST_ADMIN: ['Transfer administration before removing or demoting the last admin.', 'শেষ অ্যাডমিন অপসারণের আগে প্রশাসনের দায়িত্ব হস্তান্তর করুন।'],
    SELF_REMOVAL_BLOCKED: ['You cannot remove yourself. Assign another admin and ask them to remove your membership.', 'নিজেকে সরানো যাবে না। অন্য অ্যাডমিনকে দায়িত্ব দিয়ে আপনার সদস্যপদ সরাতে বলুন।'],
    FAMILY_HAS_MEMBERS: ['Reassign this family’s members before archiving it.', 'পরিবার সংরক্ষণের আগে এর সদস্যদের অন্য পরিবারে নির্ধারণ করুন।'],
    FAMILY_ARCHIVED: ['This family is archived for the selected month.', 'নির্বাচিত মাসে এই পরিবার সংরক্ষিত।'],
    FUTURE_PAYMENT: ['Future payments cannot be recorded. Choose the current month or an earlier month.', 'ভবিষ্যতের চাঁদা রেকর্ড করা যাবে না। বর্তমান বা আগের মাস বেছে নিন।'],
    LATER_PAYMENT_EXISTS: ['Clear later paid months first before marking this earlier month pending.', 'এই আগের মাস বকেয়া করার আগে পরের পরিশোধিত মাসগুলো বকেয়া করুন।'],
    ALREADY_MEMBER: ['You already belong to this group.', 'আপনি ইতিমধ্যে এই গ্রুপের সদস্য।'],
    LOCATION_UNSUPPORTED: ['Location needs HTTPS (or localhost) and a browser with location support.', 'অবস্থানের জন্য HTTPS (অথবা localhost) ও উপযুক্ত ব্রাউজার প্রয়োজন।'],
    LOCATION_DENIED: ['Location permission was denied. You can allow it in your browser’s site settings, then try again.', 'অবস্থানের অনুমতি দেওয়া হয়নি। ব্রাউজারের সাইট সেটিংসে অনুমতি দিয়ে আবার চেষ্টা করুন।'],
    LOCATION_TIMEOUT: ['Finding your location took too long. Try again where your device has a clearer signal.', 'অবস্থান পেতে বেশি সময় লাগছে। ভালো সিগন্যাল আছে এমন জায়গায় আবার চেষ্টা করুন।'],
    LOCATION_UNAVAILABLE: ['Your device could not determine a location. Check location services and try again.', 'ডিভাইস অবস্থান নির্ধারণ করতে পারেনি। লোকেশন সেবা পরীক্ষা করে আবার চেষ্টা করুন।'],
    PRAYER_UNAVAILABLE: ['Prayer times could not be calculated for this location and date. Check the method and consult a local timetable.', 'এই অবস্থান ও তারিখের নামাজের সময় গণনা করা যায়নি। পদ্ধতি ও স্থানীয় সময়সূচি দেখুন।'],
    COMPASS_UNAVAILABLE: ['No reliable compass reading is available on this device. The static true-north Qibla bearing is still shown.', 'এই ডিভাইসে নির্ভরযোগ্য কম্পাস পাঠ পাওয়া যাচ্ছে না। প্রকৃত উত্তরভিত্তিক স্থির কিবলার দিক দেখানো হচ্ছে।'],
    COMPASS_DENIED: ['Compass access was not granted. You can still use the static true-north bearing.', 'কম্পাসের অনুমতি পাওয়া যায়নি। স্থির প্রকৃত উত্তরভিত্তিক দিক ব্যবহার করতে পারেন।'],
    COMPASS_PORTRAIT: ['Hold your phone flat in portrait orientation to use this compass.', 'এই কম্পাস ব্যবহার করতে ফোন পোর্ট্রেটে সমতল রাখুন।'],
    NEARBY_UNAVAILABLE: ['The map service is unavailable. Check your connection and try again shortly.', 'মানচিত্রের সেবা পাওয়া যাচ্ছে না। সংযোগ পরীক্ষা করে একটু পরে চেষ্টা করুন।'],
    NEARBY_BUSY: ['The shared map service is busy or timed out. Please wait a minute and try again.', 'মানচিত্রের সেবা ব্যস্ত অথবা সময় শেষ হয়েছে। এক মিনিট পর আবার চেষ্টা করুন।'],
    PASSWORD_LENGTH: ['Use a password with at least 12 characters.', 'অন্তত ১২ অক্ষরের পাসওয়ার্ড ব্যবহার করুন।'],
    PASSWORD_MISMATCH: ['The two passwords do not match.', 'দুটি পাসওয়ার্ড মিলছে না।'],
    FEED_IMAGE_REQUIRED: ['Select a photo (PNG or JPG) to share on the feed. Text-only posts are not supported.', 'ফিডে শেয়ার করতে একটি ছবি (PNG বা JPG) বেছে নিন। শুধু লেখার পোস্ট সমর্থিত নয়।'],
    FEED_CAPTION_EMPTY: ['Add a short caption to go with your photo.', 'আপনার ছবির সাথে একটি সংক্ষিপ্ত ক্যাপশন লিখুন।'],
    FEED_CAPTION_LIMIT: ['Keep your caption within 180 characters.', 'আপনার ক্যাপশন ১৮০ অক্ষরের মধ্যে রাখুন।'],
    FEED_PERMISSION_REQUIRED: ['Grant repost permission in Catch Up settings before syncing social posts.', 'সোশ্যাল পোস্ট সিঙ্ক করার আগে খোঁজখবর সেটিংসে রিপোস্টের অনুমতি দিন।'],
    FEED_PERSON_REQUIRED: ['Only photos with you or family members in the frame can be reposted.', 'শুধু আপনি বা পরিবারের সদস্যরা আছেন এমন ছবিই রিপোস্ট করা যাবে।'],
  };
  const match = Object.keys(known).find(key => error.includes(key));
  return <div className="error-message" role="alert">{match ? t(...known[match]) : t('We couldn’t complete that action. Check your connection and inputs, then try again.', 'কাজটি সম্পন্ন হয়নি। সংযোগ ও তথ্য পরীক্ষা করে আবার চেষ্টা করুন।')}{!match && <details><summary>{t('Technical details', 'প্রযুক্তিগত বিবরণ')}</summary><small>{error}</small></details>}</div>;
}
