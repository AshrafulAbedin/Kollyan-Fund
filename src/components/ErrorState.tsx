import { useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { Check, ChevronDown, Clock3, Copy, KeyRound, LockKeyhole, MapPinOff, PencilLine, PlugZap, RotateCcw, TriangleAlert, WifiOff, X } from 'lucide-react';
import { useStore } from '../lib/store';

type Kind = 'offline' | 'session' | 'invite' | 'permission' | 'setup' | 'device' | 'input' | 'unknown';
type Text = [string, string];

/** Error codes raised by the database and the app, with the sentence a person needs to fix them. */
const KNOWN: Record<string, Text> = {
    OVERDUE_FIRST: ['Clear earlier unpaid months before recording this payment.', 'এই অর্থ জমা দেওয়ার আগে আগের বকেয়া মাসগুলো পরিশোধ করুন।'],
    BEFORE_START: ['This month is before the family’s contribution start.', 'এই মাস পরিবারের চাঁদা শুরুর আগের।'],
    ADMIN_ONLY: ['Only a group admin can make this change.', 'শুধু গ্রুপ অ্যাডমিন এই পরিবর্তন করতে পারবেন।'],
    LIVE_ONLY: ['Connect a project to use this multi-user feature. Demo changes stay on this device.', 'একাধিক ব্যবহারকারীর জন্য প্রকল্প সংযুক্ত করুন। ডেমোর পরিবর্তন এই ডিভাইসে থাকে।'],
    FILE_TYPE: ['Choose a PDF, PNG, JPG, DOC or DOCX file. Gallery accepts PNG and JPG only.', 'PDF, PNG, JPG, DOC বা DOCX ফাইল বেছে নিন। গ্যালারিতে শুধু PNG ও JPG।'],
    FILE_SIZE: ['Choose a non-empty file smaller than 10 MB.', '১০ মেগাবাইটের কম একটি ফাইল বেছে নিন।'],
    DEMO_FILE_SIZE: ['Demo uploads are limited to 2 MB per file.', 'ডেমোতে প্রতি ফাইলের সীমা ২ মেগাবাইট।'],
    AUTH_REQUIRED: ['Your sign-in has ended. Sign in with Google again to continue.', 'আপনার সাইন ইনের মেয়াদ শেষ হয়েছে। চালিয়ে যেতে আবার Google দিয়ে সাইন ইন করুন।'],
    AUTH_EMAIL_UNVERIFIED: ['That Google account has no verified email address. Use another Google account.', 'এই Google অ্যাকাউন্টে যাচাই করা ইমেইল নেই। অন্য Google অ্যাকাউন্ট ব্যবহার করুন।'],
    AUTH_NOT_CONFIGURED: ['Google sign-in isn’t set up on this server yet. The site owner needs to add the Google client ID and secret.', 'এই সার্ভারে Google সাইন ইন এখনো সেটআপ হয়নি। সাইটের মালিককে Google ক্লায়েন্ট আইডি ও সিক্রেট যোগ করতে হবে।'],
    AUTH_DISABLED: ['This account has been disabled. Contact your group admin.', 'এই অ্যাকাউন্টটি নিষ্ক্রিয় করা হয়েছে। আপনার গ্রুপ অ্যাডমিনের সাথে যোগাযোগ করুন।'],
    FILE_MISSING: ['This file could not be found. An admin can delete it and upload it again.', 'ফাইলটি পাওয়া যায়নি। অ্যাডমিন এটি মুছে আবার আপলোড করতে পারেন।'],
    SERVER_ERROR: ['Something went wrong on the server. Please try again in a moment.', 'সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।'],
    NOT_CONNECTED: ['The backend is not connected yet. Follow the setup guide in the project README.', 'ব্যাকএন্ড এখনো সংযুক্ত হয়নি। প্রকল্পের README অনুসরণ করুন।'],
    INVITE_INVALID: ['That code doesn’t work. It may be mistyped, expired or revoked. Ask your group admin for a new code.', 'কোডটি কাজ করছে না। এটি ভুল লেখা, মেয়াদোত্তীর্ণ বা বাতিল হতে পারে। গ্রুপ অ্যাডমিনের কাছে নতুন কোড চান।'],
    INVALID_EXPIRY: ['Choose 1 hour, 24 hours or 7 days for the code.', 'কোডের মেয়াদ ১ ঘণ্টা, ২৪ ঘণ্টা বা ৭ দিন বেছে নিন।'],
    CLIPBOARD_UNAVAILABLE: ['Copying isn’t available here. Select the code and copy it manually.', 'এখানে কপি করা যাচ্ছে না। কোডটি নির্বাচন করে নিজে কপি করুন।'],
    ANNUAL_LOCKED: ['Annual reports unlock after the year ends and all required payments are complete.', 'বছর শেষ ও সব প্রয়োজনীয় চাঁদা পরিশোধ হলে বার্ষিক প্রতিবেদন খোলা হবে।'],
    LAST_ADMIN: ['Transfer administration before removing or demoting the last admin.', 'শেষ অ্যাডমিন অপসারণের আগে প্রশাসনের দায়িত্ব হস্তান্তর করুন।'],
    HOST_ONLY: ['Only the group’s host can make this change.', 'শুধু গ্রুপের হোস্ট এই পরিবর্তন করতে পারবেন।'],
    HOST_PROTECTED: ['The host can’t be demoted or removed. The host can hand the role to someone else first.', 'হোস্টকে পদচ্যুত বা সরানো যায় না। হোস্ট আগে অন্য কাউকে দায়িত্ব হস্তান্তর করতে পারেন।'],
    ALREADY_HOST: ['You’re already the host of this group.', 'আপনি ইতিমধ্যে এই গ্রুপের হোস্ট।'],
    CONTRIBUTION_INVALID: ['Enter a per-family contribution greater than 0.', 'প্রতি পরিবারের চাঁদা ০-এর বেশি লিখুন।'],
    TARGET_INVALID: ['Enter a monthly group target greater than 0.', 'গ্রুপের মাসিক লক্ষ্য ০-এর বেশি লিখুন।'],
    SELF_REMOVAL_BLOCKED: ['You cannot remove yourself. Ask the host or an admin to remove your membership. A host hands the role over first.', 'নিজেকে সরানো যাবে না। হোস্ট বা একজন অ্যাডমিনকে আপনার সদস্যপদ সরাতে বলুন। হোস্ট হলে আগে দায়িত্ব হস্তান্তর করুন।'],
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
const KIND_OF: Partial<Record<string, Kind>> = {
  INVITE_INVALID: 'invite', ALREADY_MEMBER: 'invite',
  ADMIN_ONLY: 'permission', LAST_ADMIN: 'permission', HOST_ONLY: 'permission', HOST_PROTECTED: 'permission', SELF_REMOVAL_BLOCKED: 'permission', FEED_PERMISSION_REQUIRED: 'permission',
  NOT_CONNECTED: 'setup', LIVE_ONLY: 'setup', AUTH_REQUIRED: 'session', AUTH_EMAIL_UNVERIFIED: 'session', AUTH_DISABLED: 'permission', AUTH_NOT_CONFIGURED: 'setup',
  NEARBY_UNAVAILABLE: 'offline', NEARBY_BUSY: 'offline',
};
const TITLE_OF: Partial<Record<string, Text>> = {
  ALREADY_MEMBER: ['You’re already a member', 'আপনি ইতিমধ্যে সদস্য'],
  LIVE_ONLY: ['Available once connected', 'সংযোগের পর পাওয়া যাবে'],
  NEARBY_BUSY: ['The map service is busy', 'মানচিত্রের সেবা ব্যস্ত'],
};
/** Messages that arrive as plain text (browser, auth or network), sorted into the same kinds. */
const PATTERNS: [RegExp, Kind, Text?][] = [
  [/failed to fetch|networkerror|network request failed|load failed|err_internet|err_network|fetch failed|timed? ?out/i, 'offline'],
  [/sign-in was not completed/i, 'session', ['Google sign-in didn’t finish. Please try again.', 'Google সাইন ইন শেষ হয়নি। আবার চেষ্টা করুন।']],
  [/sign-in expired/i, 'session', ['That sign-in link expired. Start Google sign-in again in this browser.', 'সাইন ইনের মেয়াদ শেষ। এই ব্রাউজারে আবার Google সাইন ইন শুরু করুন।']],
  [/jwt|refresh ?token|unauthori[sz]ed|session.*expired|token.*expired|invalid-token|\b401\b/i, 'session'],
  [/schema is not configured|not found in type|no such type/i, 'setup', ['The server isn’t fully set up for this yet. Ask the person who runs your Kollyan Fund to finish the setup.', 'সার্ভার এখনো পুরোপুরি প্রস্তুত নয়। যিনি কল্যাণ ফান্ড চালান তাঁকে সেটআপ শেষ করতে বলুন।']],
  [/permission|forbidden|not allowed|\b403\b/i, 'permission'],
];
const KINDS: Record<Kind, { icon: LucideIcon; title: Text; text: Text }> = {
  offline: { icon: WifiOff, title: ['Can’t reach the server', 'সার্ভারে পৌঁছানো যাচ্ছে না'], text: ['Check your internet connection, then try again. Nothing you typed was lost.', 'ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন। আপনার লেখা কিছুই হারায়নি।'] },
  session: { icon: Clock3, title: ['Please sign in again', 'আবার সাইন ইন করুন'], text: ['Your session ended to keep your account safe. Sign in again to carry on.', 'আপনার অ্যাকাউন্ট সুরক্ষিত রাখতে সেশন শেষ হয়েছে। চালিয়ে যেতে আবার সাইন ইন করুন।'] },
  invite: { icon: KeyRound, title: ['That code didn’t work', 'কোডটি কাজ করেনি'], text: KNOWN.INVITE_INVALID },
  permission: { icon: LockKeyhole, title: ['You can’t do that here', 'এখানে এটি করা যাবে না'], text: ['Your role in this community doesn’t allow this. Ask a group admin for help.', 'এই কমিউনিটিতে আপনার ভূমিকায় এটি করা যায় না। গ্রুপ অ্যাডমিনের সাহায্য নিন।'] },
  setup: { icon: PlugZap, title: ['Not set up yet', 'এখনো সেটআপ হয়নি'], text: KNOWN.NOT_CONNECTED },
  device: { icon: MapPinOff, title: ['Your device couldn’t help with that', 'ডিভাইস থেকে তথ্য পাওয়া যায়নি'], text: ['Check your device’s location and sensor settings, then try again.', 'ডিভাইসের লোকেশন ও সেন্সর সেটিংস দেখে আবার চেষ্টা করুন।'] },
  input: { icon: PencilLine, title: ['Let’s fix that', 'একটু ঠিক করে নিন'], text: ['Something in the form needs a change.', 'ফর্মের কিছু তথ্য বদলাতে হবে।'] },
  unknown: { icon: TriangleAlert, title: ['Something went wrong', 'কিছু একটা সমস্যা হয়েছে'], text: ['We couldn’t finish that. Try again in a moment. If it keeps happening, share the details below with your admin.', 'কাজটি শেষ করা যায়নি। একটু পরে আবার চেষ্টা করুন। বারবার হলে নিচের বিবরণ অ্যাডমিনকে জানান।'] },
};

/** Sorts any thrown message into a kind, a title and a sentence the reader can act on. */
export function describeError(error: string): { kind: Kind; title: Text; text: Text; known: boolean } {
  const code = Object.keys(KNOWN).find(key => error.includes(key));
  if (code) {
    const kind = KIND_OF[code] || (/^(LOCATION|COMPASS|PRAYER)_/.test(code) ? 'device' : 'input');
    return { kind, title: TITLE_OF[code] || KINDS[kind].title, text: KNOWN[code], known: true };
  }
  const match = PATTERNS.find(([pattern]) => pattern.test(error));
  const kind = match?.[1] || 'unknown';
  return { kind, title: KINDS[kind].title, text: match?.[2] || KINDS[kind].text, known: false };
}

/**
 * Friendly error card: an icon tile that shakes in, a plain title, one sentence on what to do,
 * and optional retry/dismiss actions. Raw technical text stays behind a "Details" toggle.
 */
export function ErrorMessage({ error, onRetry, onDismiss, page }: { error: string; onRetry?: () => void; onDismiss?: () => void; page?: boolean }) {
  const { t } = useStore();
  const [open, setOpen] = useState(false); const [copied, setCopied] = useState(false);
  const { kind, title, text, known } = describeError(error);
  const Icon = KINDS[kind].icon;
  const copy = async () => { try { await navigator.clipboard.writeText(error); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* The text is selectable as a fallback. */ } };
  return <MotionConfig reducedMotion="user">
    <motion.div key={error} className={`error-state error-state-${kind} ${page ? 'error-state-page' : ''}`} role="alert"
      initial={{ opacity: 0, x: 0 }} animate={{ opacity: 1, x: kind === 'offline' ? 0 : [0, -7, 6, -3, 0] }} transition={{ duration: .42, ease: 'easeOut' }}>
      <motion.span className="error-state-art" aria-hidden="true" initial={{ scale: .5, rotate: -18 }} animate={{ scale: 1, rotate: -5 }} transition={{ type: 'spring', bounce: .55, duration: .5, delay: .05 }}>
        <Icon size={page ? 30 : 20} strokeWidth={2.1}/>
        <motion.span className="error-state-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', bounce: .6, duration: .4, delay: .22 }}>{kind === 'offline' ? '…' : '!'}</motion.span>
      </motion.span>
      <div className="error-state-copy">
        <strong>{t(...title)}</strong>
        <p>{t(...text)}</p>
        {(onRetry || !known) && <div className="error-state-actions">
          {onRetry && <button type="button" className="error-state-retry" onClick={onRetry}><RotateCcw size={14}/>{t('Try again', 'আবার চেষ্টা করুন')}</button>}
          {!known && <button type="button" className="error-state-link" aria-expanded={open} onClick={() => setOpen(!open)}>{t('Details', 'বিস্তারিত')}<ChevronDown size={14} className={open ? 'is-open' : ''}/></button>}
        </div>}
        {open && <div className="error-state-details"><code>{error}</code><button type="button" className="error-state-link" onClick={copy}>{copied ? <Check size={14}/> : <Copy size={14}/>}{copied ? t('Copied', 'কপি হয়েছে') : t('Copy', 'কপি')}</button></div>}
      </div>
      {onDismiss && <button type="button" className="icon-button error-state-close" aria-label={t('Dismiss', 'বন্ধ করুন')} onClick={onDismiss}><X size={16}/></button>}
    </motion.div>
  </MotionConfig>;
}
