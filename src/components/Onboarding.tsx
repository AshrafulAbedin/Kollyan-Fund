import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, ArrowRight, Briefcase, Building2, Check, ChevronDown, Compass, Crown, Globe2, Hourglass, House, KeyRound, Landmark, LockKeyhole, Plus, ReceiptText, Search, ShieldCheck, Sparkles, Trophy, UserCheck, Users, X } from 'lucide-react';
import { fundRequest, signOut } from '../lib/api';
import { useStore } from '../lib/store';
import { categories, currentMonth } from '../lib/domain';
import type { Category } from '../lib/domain';
import { Button, Empty, ErrorMessage } from './ui';
import { categoryBn, JoinGroup } from '../pages/Groups';
import type { PublicGroup } from '../pages/Groups';

/** localStorage key: 'pending' starts the guided tour as soon as the user's first group loads; 'done' stops it auto-starting. */
export const tourKey = (userId: string) => `kollyan-tour:${userId}`;
/** localStorage key holding the name of a public group the user asked to join. */
export const requestKey = (userId: string) => `kollyan-pending-request:${userId}`;

type Path = 'create' | 'browse';
const categoryIcon: Record<Category, LucideIcon> = { Residential: Building2, Office: Briefcase, Sports: Trophy, Club: Users, Religion: Landmark, Other: Sparkles };
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
const panelMotion = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: .22, ease: [.22, 1, .3, 1] as const } };

/** Pulls the code out of a pasted invite link, shows 8-character codes as XXXX-XXXX and checks the code's shape. */
export function readInvite(value: string) {
  const link = /invite=([^&#\s]+)/i.exec(value);
  const raw = (link ? decodeURIComponent(link[1]) : value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
  // Current codes: 8 characters without look-alikes (0, 1, I, O). Older codes: 32 hexadecimal characters.
  const valid = /^[2-9A-HJ-NP-Z]{8}$/.test(raw) || /^[0-9A-F]{32}$/.test(raw);
  return { code: raw.length > 4 && raw.length <= 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw, length: raw.length, fromLink: !!link, valid };
}

/** First-run screen for a signed-in user who doesn't belong to any community yet. */
export function Onboarding({ navigate }: { navigate: (page: string) => void }) {
  const { t, userId, language, setLanguage } = useStore();
  const [invite] = useState(() => new URLSearchParams(location.search).get('invite') || sessionStorage.getItem('kollyan-pending-invite') || '');
  const [path, setPath] = useState<Path | null>(null); const [search, setSearch] = useState('');
  const [pending, setPending] = useState(() => localStorage.getItem(requestKey(userId)) || '');
  const [signOutError, setSignOutError] = useState('');
  const open = (next: Path | null) => { setPath(next); window.scrollTo({ top: 0, behavior: 'instant' }); };
  // Mark the tour before the request: the app swaps this screen for the fund as soon as the new group loads.
  const beforeJoin = () => { localStorage.setItem(tourKey(userId), 'pending'); navigate('dashboard'); };
  const joinFailed = () => localStorage.removeItem(tourKey(userId));
  const requestSent = (name: string) => { localStorage.setItem(requestKey(userId), name); localStorage.setItem(tourKey(userId), 'pending'); setPending(name); };
  const steps = [
    { title: t('Find your community', 'কমিউনিটি খুঁজুন'), note: t('You are here', 'আপনি এখানে আছেন') },
    { title: t('Quick tour', 'ছোট্ট পরিচিতি'), note: t('About 1 minute', 'প্রায় ১ মিনিট') },
    { title: t('Start together', 'একসাথে শুরু'), note: t('Invite your family', 'পরিবারকে আমন্ত্রণ জানান') },
  ];
  const perks = [t('You become the admin', 'আপনি অ্যাডমিন হবেন'), t('Get an invite code to share', 'শেয়ার করার আমন্ত্রণ কোড পাবেন'), t('Decide who can join', 'কে যোগ দেবে তা আপনি ঠিক করবেন')];
  const trust: { icon: LucideIcon; title: string; text: string }[] = [
    { icon: ShieldCheck, title: t('Google-verified access', 'Google যাচাইকৃত প্রবেশ'), text: t('Everyone signs in with Google, so you always know who is who.', 'সবাই Google দিয়ে সাইন ইন করেন, তাই কে কোন জন তা সবসময় জানা থাকে।') },
    { icon: LockKeyhole, title: t('A private ledger', 'গোপন হিসাবের খাতা'), text: t('Contributions, expenses and files stay inside your community.', 'চাঁদা, খরচ ও ফাইল আপনার কমিউনিটির ভেতরেই থাকে।') },
    { icon: UserCheck, title: t('Admins approve members', 'অ্যাডমিন সদস্য অনুমোদন করেন'), text: t('Join requests to public groups wait until an admin says yes.', 'পাবলিক গ্রুপে যোগদানের আবেদন অ্যাডমিন রাজি না হওয়া পর্যন্ত অপেক্ষায় থাকে।') },
    { icon: ReceiptText, title: t('One shared record', 'সবার জন্য একই হিসাব'), text: t('Every taka in and out is logged, so the whole group can check it.', 'প্রতিটি টাকার জমা ও খরচ লেখা থাকে, তাই পুরো গ্রুপ মিলিয়ে দেখতে পারে।') },
  ];
  const questions = [
    [t('What is a community?', 'কমিউনিটি কী?'), t('A group, such as a family, building, office or club, that pools money into one fund and keeps track of it together. Each community has its own members, balance and history.', 'পরিবার, ভবন, অফিস বা ক্লাবের মতো একটি দল, যারা এক তহবিলে টাকা জমায় এবং একসাথে হিসাব রাখে। প্রতিটি কমিউনিটির নিজস্ব সদস্য, ব্যালেন্স ও ইতিহাস থাকে।')],
    [t('Who can see our numbers?', 'আমাদের হিসাব কে দেখতে পারে?'), t('Only members of your community.', 'শুধু আপনার কমিউনিটির সদস্যরা।')],
    [t('How long does approval take?', 'অনুমোদন পেতে কত সময় লাগে?'), t('It depends on the admin. You’ll get a notification as soon as they respond.', 'এটি অ্যাডমিনের উপর নির্ভর করে। তিনি সাড়া দিলেই আপনি বিজ্ঞপ্তি পাবেন।')],
    [t('I lost my invite. What now?', 'আমন্ত্রণ হারিয়ে ফেলেছি। এখন কী করব?'), t('Ask your admin to share the code or link again.', 'অ্যাডমিনকে কোড বা লিংকটি আবার পাঠাতে বলুন।')],
  ];
  const joinCard = <JoinCard initial={invite} onBefore={beforeJoin} onFail={joinFailed}/>;
  return <MotionConfig reducedMotion="user"><div className="onboard">
    <AnimatePresence mode="wait" initial={false}>
      {!path ? <motion.div key="landing" className="onboard-landing" {...panelMotion}>
        <header className="onboard-hero">
          <div className="onboard-hero-copy">
            <span className="eyebrow">{t('WELCOME TO KOLLYAN FUND', 'কল্যাণ ফান্ডে স্বাগতম')}</span>
            <h1>{t('Let’s find your community', 'চলুন আপনার কমিউনিটি খুঁজে নিই')}</h1>
            <p>{t('Everything here happens inside a community: families pooling money and keeping track of it together. Start one, or join the one you were invited to.', 'এখানে সবকিছু একটি কমিউনিটির ভেতরে হয়: পরিবারগুলো মিলে টাকা জমায় এবং একসাথে হিসাব রাখে। নতুন একটি শুরু করুন, অথবা আমন্ত্রিত কমিউনিটিতে যোগ দিন।')}</p>
            <ol className="onboard-steps" aria-label={t('Getting started progress', 'শুরু করার অগ্রগতি')}>
              {steps.map((step, i) => <li key={step.title} className={i === 0 ? 'is-current' : ''} aria-current={i === 0 ? 'step' : undefined}><span className="onboard-step-number">{i + 1}</span><span><strong>{step.title}</strong><small>{step.note}</small></span></li>)}
            </ol>
            <div className="onboard-steps-compact">
              <p><strong>{t('Step 1 of 3', '৩টির মধ্যে ১ম ধাপ')} · {steps[0].title}</strong><span>{t('Next', 'এরপর')}: {steps[1].title}</span></p>
              <div aria-hidden="true"><i/><i/><i/></div>
            </div>
          </div>
          <FundArt caption={t('Your family’s fund, together.', 'আপনার পরিবারের তহবিল, একসাথে।')}/>
        </header>
        {pending && <div className="onboard-pending" role="status">
          <span className="onboard-pending-icon"><Hourglass size={18}/></span>
          <p><strong>{t(`Request sent to ${pending}`, `${pending}-এ আবেদন পাঠানো হয়েছে`)}</strong>{t('We’ll notify you when an admin approves it. You can keep exploring meanwhile.', 'অ্যাডমিন অনুমোদন দিলে আপনাকে জানানো হবে। ততক্ষণ অন্যভাবেও চেষ্টা করতে পারেন।')}</p>
          <button className="icon-button" aria-label={t('Dismiss', 'বন্ধ করুন')} onClick={() => { localStorage.removeItem(requestKey(userId)); setPending(''); }}><X size={17}/></button>
        </div>}
        <section className="onboard-begin" aria-labelledby="onboard-begin">
          <div className="onboard-section-heading"><h2 id="onboard-begin">{t('How would you like to begin?', 'কীভাবে শুরু করতে চান?')}</h2><p>{t('Pick one. You can join or start more communities later.', 'একটি বেছে নিন। পরে আরও কমিউনিটিতে যোগ দিতে বা নতুন শুরু করতে পারবেন।')}</p></div>
          <div className="onboard-choices">
            {/* Someone who opened an invite link came to join, so that card goes first. */}
            {invite && joinCard}
            <ChoiceCard tone="create" featured={!invite} icon={Plus} tag={t('About 1 minute', 'প্রায় ১ মিনিট')} title={t('Start a new community', 'নতুন কমিউনিটি শুরু করুন')} text={t('Set up a shared fund for your building, office or club. You’ll be its host.', 'আপনার ভবন, অফিস বা ক্লাবের জন্য যৌথ তহবিল খুলুন। আপনি হবেন হোস্ট।')}>
              <ul className="onboard-perks">{perks.map(perk => <li key={perk}><Check size={16} strokeWidth={2.6}/>{perk}</li>)}</ul>
              <Button variant={invite ? 'secondary' : 'primary'} className="onboard-card-button" onClick={() => open('create')}>{t('Create community', 'কমিউনিটি তৈরি করুন')}<ArrowRight size={17}/></Button>
            </ChoiceCard>
            {!invite && joinCard}
            <ChoiceCard tone="browse" icon={Compass} tag={t('Needs approval', 'অনুমোদন লাগবে')} title={t('Browse public communities', 'পাবলিক কমিউনিটি দেখুন')} text={t('Look for a group near you and ask its admin to let you in.', 'কাছের কোনো গ্রুপ খুঁজুন এবং অ্যাডমিনের কাছে যোগদানের আবেদন করুন।')}>
              <form className="onboard-card-form onboard-card-search" onSubmit={e => { e.preventDefault(); open('browse'); }}>
                <label htmlFor="onboard-search">{t('Search by name', 'নাম দিয়ে খুঁজুন')}</label>
                <div className="onboard-card-row"><span className="onboard-search-field"><Search size={18}/><input id="onboard-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('e.g. Mirpur', 'যেমন: মিরপুর')}/></span><Button variant="secondary">{t('Browse', 'দেখুন')}<ArrowRight size={17}/></Button></div>
                <small>{t('We’ll notify you when an admin accepts your request.', 'অ্যাডমিন আবেদন গ্রহণ করলে আপনাকে জানানো হবে।')}</small>
              </form>
            </ChoiceCard>
          </div>
        </section>
        <section className="onboard-trust" aria-labelledby="onboard-trust">
          <h2 id="onboard-trust">{t('Built for money you share with people you trust', 'বিশ্বস্ত মানুষদের সাথে মিলে টাকা জমানোর জন্য তৈরি')}</h2>
          <ul>{trust.map(item => <li key={item.title}><item.icon size={28} strokeWidth={1.8}/><div><h3>{item.title}</h3><p>{item.text}</p></div></li>)}</ul>
        </section>
        <section className="onboard-faq" aria-labelledby="onboard-faq">
          <h2 id="onboard-faq">{t('Questions before you start', 'শুরুর আগে কিছু প্রশ্ন')}</h2>
          <div>{questions.map(([question, answer], i) => <details key={i} open={i === 0}><summary>{question}<ChevronDown size={18}/></summary><p>{answer}</p></details>)}</div>
        </section>
      </motion.div> : <motion.section key={path} className="panel onboard-panel" {...panelMotion}>
        <button className="onboard-back" onClick={() => open(null)}><ArrowLeft size={16}/>{t('Choose a different way', 'অন্যভাবে শুরু করুন')}</button>
        {path === 'create' ? <CreateFlow onBefore={beforeJoin} onFail={joinFailed}/> : <BrowseFlow initial={search} onSent={requestSent} onCreate={() => open('create')}/>}
      </motion.section>}
    </AnimatePresence>
    {signOutError && <ErrorMessage error={signOutError} onDismiss={() => setSignOutError('')}/>}
    <footer className="onboard-footer">
      <span>Kollyan Fund · {t('Together, for each other', 'একসাথে, একে অপরের জন্য')}</span>
      <div><button lang={language === 'en' ? 'bn' : 'en'} onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}>{language === 'en' ? 'বাংলা' : 'English'}</button><button onClick={() => { signOut().catch((e: Error) => setSignOutError(e.message)); }}>{t('Sign out', 'সাইন আউট')}</button></div>
    </footer>
  </div></MotionConfig>;
}

/** The fund box with coins and notes, on the brand colour in both themes. Decoration only: hidden on phones. */
function FundArt({ caption }: { caption: string }) {
  return <div className="onboard-art" aria-hidden="true">
    <svg viewBox="0 0 300 260" fill="none" stroke="#6e8530" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <g fill="#c6e064">
        <path d="M95 120l55-24 55 24v100l-55 24-55-24z"/>
        <circle cx="62" cy="70" r="26"/><circle cx="244" cy="96" r="24"/>
        <rect x="160" y="22" width="76" height="42" rx="4" transform="rotate(14 198 43)"/>
        <rect x="56" y="150" width="60" height="34" rx="4" transform="rotate(-18 86 167)"/>
      </g>
      <path d="M95 120l55 24 55-24M150 144v100"/><path d="M128 108l22-9 22 9-22 9z" fill="#b3cf54"/>
      <rect x="112" y="170" width="30" height="16" rx="2"/>
      <circle cx="62" cy="70" r="20" strokeDasharray="3 4"/><circle cx="244" cy="96" r="18" strokeDasharray="3 4"/>
      <path d="M30 128c18-6 34 2 48 14M270 150c-14-2-28 6-38 20M150 40c-6 14-6 30 0 44"/>
    </svg>
    <span>{caption}</span>
  </div>;
}

function ChoiceCard({ tone, featured, icon: Icon, tag, title, text, children }: { tone: 'create' | 'join' | 'browse'; featured?: boolean; icon: LucideIcon; tag: string; title: string; text: string; children: ReactNode }) {
  return <article className={`onboard-card onboard-card-${tone} ${featured ? 'is-featured' : ''}`}>
    <div className="onboard-card-top"><span className="onboard-card-icon"><Icon size={26}/></span><span className="onboard-card-tag">{tag}</span></div>
    <div><h3>{title}</h3><p>{text}</p></div>
    {children}
  </article>;
}

function FlowHeading({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return <div className="onboard-flow-heading"><span className="onboard-flow-icon"><Icon size={22}/></span><div><h1>{title}</h1><p className="muted">{text}</p></div></div>;
}

function CreateFlow({ onBefore, onFail }: { onBefore: () => void; onFail: () => void }) {
  const { t, rpc } = useStore();
  const [stage, setStage] = useState(0);
  const [name, setName] = useState(''); const [description, setDescription] = useState('');
  const [category, setCategory] = useState<Category | null>(null);
  const [isPublic, setPublic] = useState(false); const [start, setStart] = useState(currentMonth().slice(0, 7));
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const stages = [t('Name it', 'নাম দিন'), t('Pick a type', 'ধরন বাছুন'), t('Who can join', 'কে যোগ দিতে পারবে')];
  const ideas = [t('Green Valley Residents', 'গ্রিন ভ্যালি বাসিন্দা'), t('Office Welfare Fund', 'অফিস কল্যাণ তহবিল'), t('Masjid Committee', 'মসজিদ কমিটি')];
  const ready = [!!name.trim(), !!category, stage === 2];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (stage < 2) { if (ready[stage]) setStage(stage + 1); return; }
    setBusy(true); setError(''); onBefore();
    try { await rpc('create_group', { p_name: name.trim(), p_description: description.trim(), p_category: category || 'Other', p_public: isPublic, p_start: `${start}-01` }); }
    catch (err) { onFail(); setError((err as Error).message); setBusy(false); }
  };
  const pick = (value: Category) => { setCategory(value); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setStage(2), 260); };
  const CategoryIcon = category ? categoryIcon[category] : House;
  return <>
    <FlowHeading icon={Plus} title={t('Start your community', 'আপনার কমিউনিটি শুরু করুন')} text={t('Three quick choices. You can add a contribution amount or target later in Fund settings.', 'তিনটি ছোট সিদ্ধান্ত। চাঁদার পরিমাণ বা লক্ষ্য পরে তহবিল সেটিংসে যোগ করতে পারবেন।')}/>
  <div className="onboard-create">
    <form className="onboard-create-form" onSubmit={submit}>
      <ol className="onboard-substeps">
        {stages.map((label, i) => <li key={label} className={i === stage ? 'is-current' : i < stage ? 'is-done' : ''}><button type="button" disabled={i > stage} onClick={() => setStage(i)} aria-current={i === stage ? 'step' : undefined}><span>{i < stage ? <Check size={13}/> : i + 1}</span>{label}</button></li>)}
      </ol>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={stage} className="onboard-stage" {...panelMotion}>
          {stage === 0 && <>
            <label className="field"><span>{t('Community name', 'কমিউনিটির নাম')}</span><input autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder={t('e.g. Green Valley Residents', 'যেমন: গ্রিন ভ্যালি বাসিন্দা')}/></label>
            <div className="onboard-ideas"><span className="muted">{t('Need an idea?', 'আইডিয়া লাগবে?')}</span>{ideas.map(idea => <button type="button" key={idea} className="onboard-idea" onClick={() => setName(idea)}>{idea}</button>)}</div>
            <label className="field"><span>{t('Short description (optional)', 'সংক্ষিপ্ত বিবরণ (ঐচ্ছিক)')}</span><textarea rows={2} maxLength={500} value={description} onChange={e => setDescription(e.target.value)} placeholder={t('What is this fund for?', 'এই তহবিল কীসের জন্য?')}/></label>
          </>}
          {stage === 1 && <div className="onboard-categories" role="radiogroup" aria-label={t('Community type', 'কমিউনিটির ধরন')}>
            {categories.map(c => { const Icon = categoryIcon[c]; return <button type="button" role="radio" aria-checked={category === c} key={c} className={`onboard-category ${category === c ? 'is-selected' : ''}`} onClick={() => pick(c)}><Icon size={22}/>{t(c, categoryBn[c])}{category === c && <Check size={15} className="onboard-category-check"/>}</button>; })}
          </div>}
          {stage === 2 && <>
            <div className="onboard-visibility" role="radiogroup" aria-label={t('Who can find this community', 'কে এই কমিউনিটি খুঁজে পাবে')}>
              {[{ value: false, icon: LockKeyhole, title: t('Private', 'প্রাইভেট'), text: t('Only people you send an invite code to can join.', 'শুধু যাদের আমন্ত্রণ কোড দেবেন তারাই যোগ দিতে পারবে।') }, { value: true, icon: Globe2, title: t('Public', 'পাবলিক'), text: t('Signed-in users can find it and ask to join.', 'সাইন ইন করা ব্যবহারকারীরা খুঁজে পেয়ে আবেদন করতে পারবে।') }].map(option => <button type="button" role="radio" aria-checked={isPublic === option.value} key={option.title} className={`onboard-option ${isPublic === option.value ? 'is-selected' : ''}`} onClick={() => setPublic(option.value)}><option.icon size={20}/><strong>{option.title}</strong><span>{option.text}</span></button>)}
            </div>
            <label className="field"><span>{t('Start tracking from', 'হিসাব শুরুর মাস')}</span><input type="month" min="2000-01" required value={start} onChange={e => setStart(e.target.value)}/><small className="muted">{t('Pick an earlier month if your community already collects money.', 'আগে থেকেই টাকা তোলা হলে আগের মাস বেছে নিন।')}</small></label>
          </>}
        </motion.div>
      </AnimatePresence>
      {error && <ErrorMessage error={error} onDismiss={() => setError('')}/>}
      <div className="onboard-stage-actions">
        {stage > 0 && <Button type="button" variant="ghost" onClick={() => setStage(stage - 1)}><ArrowLeft size={16}/>{t('Back', 'পেছনে')}</Button>}
        {stage !== 1 && <Button disabled={busy || !ready[stage]}>{stage === 2 ? (busy ? t('Creating…', 'তৈরি হচ্ছে…') : t('Create my community', 'আমার কমিউনিটি তৈরি করুন')) : t('Continue', 'এগিয়ে যান')}<ArrowRight size={16}/></Button>}
      </div>
    </form>
    <aside className="onboard-preview" aria-label={t('Live preview', 'লাইভ প্রিভিউ')}>
      <span className="eyebrow">{t('LIVE PREVIEW', 'লাইভ প্রিভিউ')}</span>
      <div className="onboard-preview-card">
        <motion.span key={initials(name) || 'empty'} className="onboard-preview-mark" initial={{ scale: .6, rotate: -12 }} animate={{ scale: 1, rotate: -4 }} transition={{ type: 'spring', bounce: .5, duration: .4 }}>{initials(name) || <House size={20}/>}</motion.span>
        <span className="onboard-preview-copy"><small>{t('YOUR FAMILY GROUP', 'আপনার পারিবারিক গ্রুপ')}</small><strong>{name.trim() || t('Your community', 'আপনার কমিউনিটি')}</strong></span>
      </div>
      <div className="onboard-preview-tags">
        <span className={`soft-badge ${category ? '' : 'is-empty'}`}><CategoryIcon size={13}/>{category ? t(category, categoryBn[category]) : t('Type', 'ধরন')}</span>
        <span className="soft-badge">{isPublic ? <Globe2 size={13}/> : <LockKeyhole size={13}/>}{isPublic ? t('Public', 'পাবলিক') : t('Private', 'প্রাইভেট')}</span>
        <span className="soft-badge"><Crown size={13}/>{t('You · Host', 'আপনি · হোস্ট')}</span>
      </div>
      {description.trim() && <p className="onboard-preview-description">{description.trim()}</p>}
      <ul className="onboard-checklist">
        {stages.map((label, i) => <li key={label} className={ready[i] ? 'is-done' : ''}><span>{ready[i] && <Check size={12}/>}</span>{label}</li>)}
      </ul>
      <p className="muted onboard-preview-note">{t('After this, a short tour shows you where to add families and share your invite code.', 'এরপর একটি ছোট পরিচিতিতে দেখবেন কোথায় পরিবার যোগ করবেন ও আমন্ত্রণ কোড শেয়ার করবেন।')}</p>
    </aside>
  </div></>;
}

/** Join with a code or a pasted invite link. Only well-formed codes are sent to the server. */
function JoinCard({ initial, onBefore, onFail }: { initial: string; onBefore: () => void; onFail: () => void }) {
  const { t, rpc } = useStore();
  const [invite, setInvite] = useState(() => readInvite(initial)); const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const update = (value: string) => { setInvite(readInvite(value)); setChecked(false); setError(''); };
  const wrongShape = !invite.valid && (invite.length >= 8 || checked);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!invite.valid) { setChecked(true); return; }
    setBusy(true); setError(''); onBefore();
    try {
      await rpc('accept_invitation', { p_code: invite.code });
      const url = new URL(location.href); url.searchParams.delete('invite'); history.replaceState(null, '', url); sessionStorage.removeItem('kollyan-pending-invite');
    } catch (err) { onFail(); setError((err as Error).message); setBusy(false); }
  };
  return <ChoiceCard tone="join" featured={!!initial} icon={KeyRound} tag={t('Instant', 'তাৎক্ষণিক')} title={t('I have a code or link', 'আমার কাছে কোড বা লিংক আছে')} text={t('Your admin shared an invite? Paste it and you’re in straight away.', 'অ্যাডমিন আমন্ত্রণ পাঠিয়েছেন? পেস্ট করুন, সঙ্গে সঙ্গে যোগ দিন।')}>
    <form className={`onboard-card-form ${invite.valid ? 'is-complete' : wrongShape ? 'is-wrong' : ''}`} onSubmit={submit}>
      <label htmlFor="onboard-code">{t('Invite code or link', 'আমন্ত্রণ কোড বা লিংক')}</label>
      <div className="onboard-card-row"><input id="onboard-code" className="onboard-code-input" value={invite.code} onChange={e => update(e.target.value)} placeholder={t('Code or link', 'কোড বা লিংক')} aria-describedby="onboard-code-status" aria-invalid={wrongShape || undefined} autoComplete="off" autoCapitalize="characters" spellCheck={false}/>
        {/* Arriving from an invite link, the button takes focus so phones scroll straight to it. */}
        <Button variant={initial ? 'primary' : 'secondary'} autoFocus={!!initial} disabled={busy}>{busy ? t('Joining…', 'যোগ দেওয়া হচ্ছে…') : t('Join', 'যোগ দিন')}</Button></div>
      <small id="onboard-code-status" aria-live="polite">{invite.valid ? (invite.fromLink ? t('Code taken from your link. Press Join to get in.', 'লিংক থেকে কোড নেওয়া হয়েছে। “যোগ দিন” চাপুন।') : t('Looks good. Press Join to get in.', 'ঠিক আছে। “যোগ দিন” চাপুন।'))
        : wrongShape ? (/[01IO]/.test(invite.code) && invite.length === 8 ? t('Invite codes never use 0, 1, I or O. Check for look-alike characters.', 'আমন্ত্রণ কোডে কখনো 0, 1, I বা O থাকে না। একই রকম দেখতে অক্ষরগুলো মিলিয়ে নিন।') : t('Invite codes are 8 characters, like 7KQ2-MX4P. Check that you copied the whole code and nothing extra.', 'আমন্ত্রণ কোড ৮ অক্ষরের, যেমন 7KQ2-MX4P। পুরো কোডটি ঠিকঠাক কপি হয়েছে কিনা দেখুন।'))
        : t('Opened an invite link? You’ll land here with it filled in.', 'আমন্ত্রণ লিংক খুলেছেন? কোডটি এখানে আপনা থেকেই বসে যাবে।')}</small>
      {error && <ErrorMessage error={error} onDismiss={() => setError('')}/>}
    </form>
  </ChoiceCard>;
}

function BrowseFlow({ initial, onSent, onCreate }: { initial: string; onSent: (name: string) => void; onCreate: () => void }) {
  const { t } = useStore();
  const [search, setSearch] = useState(initial); const [category, setCategory] = useState('all');
  const [groups, setGroups] = useState<PublicGroup[]>([]); const [searching, setSearching] = useState(true);
  const [error, setError] = useState(''); const [join, setJoin] = useState<PublicGroup | null>(null);
  useEffect(() => {
    let alive = true; setSearching(true);
    const timer = setTimeout(() => { fundRequest<PublicGroup[]>('rpc', { name: 'discover_groups', args: { p_search: search, p_category: category } }).then(data => { if (!alive) return; setSearching(false); setError(''); setGroups(data || []); }, (e: Error) => { if (!alive) return; setSearching(false); setError(e.message); }); }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [search, category]);
  return <div className="onboard-browse">
    <FlowHeading icon={Compass} title={t('Browse public communities', 'পাবলিক কমিউনিটি দেখুন')} text={t('Ask to join and the admin will connect you with your family.', 'যোগদানের আবেদন করুন, অ্যাডমিন আপনাকে আপনার পরিবারের সাথে যুক্ত করবেন।')}/>
    <div className="toolbar discovery-toolbar">
      <div className="search-input"><Search size={17}/><input autoFocus placeholder={t('Search by name…', 'নাম দিয়ে খুঁজুন…')} aria-label={t('Search public groups', 'পাবলিক গ্রুপ খুঁজুন')} value={search} onChange={e => setSearch(e.target.value)}/></div>
      <div className="onboard-filter" role="group" aria-label={t('Group category', 'গ্রুপের বিভাগ')}>
        {['all', ...categories].map(c => <button type="button" key={c} aria-pressed={category === c} className={category === c ? 'is-selected' : ''} onClick={() => setCategory(c)}>{c === 'all' ? t('All', 'সব') : t(c, categoryBn[c as Category])}</button>)}
      </div>
    </div>
    {error && <ErrorMessage error={error}/>}
    <div className="discovery-results" aria-busy={searching}>
      {groups.length ? groups.map(g => { const Icon = categoryIcon[g.category] || Building2; return <div className="public-group" key={g.id}><span className="avatar"><Icon size={22}/></span><div className="grow"><h3>{g.name}</h3><span className="soft-badge">{t(g.category, categoryBn[g.category])}</span>{g.description && <p className="muted">{g.description}</p>}</div><Button variant="secondary" onClick={() => setJoin(g)}>{t('Ask to join', 'আবেদন করুন')}</Button></div>; })
        : !searching && <Empty title={t('No communities match', 'কোনো কমিউনিটি মেলেনি')} text={t('Try another search, or start your own community instead.', 'অন্যভাবে খুঁজুন, অথবা নিজেই একটি কমিউনিটি শুরু করুন।')} action={<Button variant="secondary" onClick={onCreate}><Plus size={16}/>{t('Start a community', 'কমিউনিটি শুরু করুন')}</Button>}/>}
    </div>
    {join && <JoinGroup group={join} onClose={() => setJoin(null)} onSent={() => onSent(join.name)}/>}
  </div>;
}
