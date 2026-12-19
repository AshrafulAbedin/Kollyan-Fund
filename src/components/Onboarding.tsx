import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { ArrowLeft, ArrowRight, Briefcase, Building2, Check, ClipboardPaste, Compass, Crown, Globe2, Hourglass, House, KeyRound, Landmark, Link2, LockKeyhole, Plus, Search, Sparkles, Trophy, Users, X } from 'lucide-react';
import { fundRequest } from '../lib/api';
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

type Path = 'create' | 'join' | 'browse';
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
  const { t, userId } = useStore();
  const invite = new URLSearchParams(location.search).get('invite') || sessionStorage.getItem('kollyan-pending-invite') || '';
  const [path, setPath] = useState<Path | null>(invite ? 'join' : null);
  const [pending, setPending] = useState(() => localStorage.getItem(requestKey(userId)) || '');
  // Mark the tour before the request: the app swaps this screen for the fund as soon as the new group loads.
  const beforeJoin = () => { localStorage.setItem(tourKey(userId), 'pending'); navigate('dashboard'); };
  const joinFailed = () => localStorage.removeItem(tourKey(userId));
  const requestSent = (name: string) => { localStorage.setItem(requestKey(userId), name); localStorage.setItem(tourKey(userId), 'pending'); setPending(name); };
  const choices: { id: Path; icon: LucideIcon; title: string; text: string; tag: string }[] = [
    { id: 'create', icon: Plus, title: t('Start a new community', 'নতুন কমিউনিটি শুরু করুন'), text: t('Set up a shared fund for your building, office or club. You’ll be its host.', 'আপনার ভবন, অফিস বা ক্লাবের জন্য যৌথ তহবিল খুলুন। আপনি হবেন হোস্ট।'), tag: t('About 1 minute', 'প্রায় ১ মিনিট') },
    { id: 'join', icon: KeyRound, title: t('I have a code or link', 'আমার কাছে কোড বা লিংক আছে'), text: t('Your admin shared an invite? Paste it and you’re in straight away.', 'অ্যাডমিন আমন্ত্রণ পাঠিয়েছেন? পেস্ট করুন, সঙ্গে সঙ্গে যোগ দিন।'), tag: t('Instant', 'তাৎক্ষণিক') },
    { id: 'browse', icon: Compass, title: t('Browse public communities', 'পাবলিক কমিউনিটি দেখুন'), text: t('Look for a group near you and ask its admin to let you in.', 'কাছের কোনো গ্রুপ খুঁজুন এবং অ্যাডমিনের কাছে যোগদানের আবেদন করুন।'), tag: t('Needs approval', 'অনুমোদন লাগবে') },
  ];
  const steps = [t('Find your community', 'কমিউনিটি খুঁজুন'), t('Quick tour', 'ছোট্ট পরিচিতি'), t('Start together', 'একসাথে শুরু')];
  return <MotionConfig reducedMotion="user"><div className="onboard">
    <header className="onboard-hero">
      <span className="eyebrow">{t('WELCOME TO KOLLYAN FUND', 'কল্যাণ ফান্ডে স্বাগতম')}</span>
      <h1>{t('Let’s find your community', 'চলুন আপনার কমিউনিটি খুঁজে নিই')}</h1>
      <p className="muted">{t('Everything here happens inside a community: families pooling money and keeping track of it together. Start one, or join the one you were invited to.', 'এখানে সবকিছু একটি কমিউনিটির ভেতরে হয়: পরিবারগুলো মিলে টাকা জমায় এবং একসাথে হিসাব রাখে। নতুন একটি শুরু করুন, অথবা আমন্ত্রিত কমিউনিটিতে যোগ দিন।')}</p>
      <ol className="onboard-steps" aria-label={t('Getting started progress', 'শুরু করার অগ্রগতি')}>
        {steps.map((label, i) => <li key={label} className={i === 0 ? 'is-current' : ''} aria-current={i === 0 ? 'step' : undefined}><span>{i + 1}</span>{label}</li>)}
      </ol>
    </header>
    {pending && <div className="onboard-pending" role="status">
      <span className="onboard-pending-icon"><Hourglass size={18}/></span>
      <p><strong>{t(`Request sent to ${pending}`, `${pending}-এ আবেদন পাঠানো হয়েছে`)}</strong>{t('We’ll notify you when an admin approves it. You can keep exploring meanwhile.', 'অ্যাডমিন অনুমোদন দিলে আপনাকে জানানো হবে। ততক্ষণ অন্যভাবেও চেষ্টা করতে পারেন।')}</p>
      <button className="icon-button" aria-label={t('Dismiss', 'বন্ধ করুন')} onClick={() => { localStorage.removeItem(requestKey(userId)); setPending(''); }}><X size={17}/></button>
    </div>}
    <AnimatePresence mode="wait" initial={false}>
      {!path ? <motion.div key="choices" className="onboard-choices" role="group" aria-label={t('Ways to get started', 'শুরু করার উপায়')} {...panelMotion}>
        {choices.map((choice, i) => <button key={choice.id} className={`onboard-choice onboard-choice-${i + 1}`} onClick={() => setPath(choice.id)}>
          <span className="onboard-choice-icon"><choice.icon size={24}/></span>
          <span className="onboard-choice-tag">{choice.tag}</span>
          <strong>{choice.title}</strong>
          <span className="onboard-choice-text">{choice.text}</span>
          <span className="onboard-choice-go">{t('Choose', 'বেছে নিন')}<ArrowRight size={16}/></span>
        </button>)}
      </motion.div> : <motion.section key={path} className="panel onboard-panel" {...panelMotion}>
        <button className="onboard-back" onClick={() => setPath(null)}><ArrowLeft size={16}/>{t('Choose a different way', 'অন্যভাবে শুরু করুন')}</button>
        {path === 'create' && <CreateFlow onBefore={beforeJoin} onFail={joinFailed}/>}
        {path === 'join' && <JoinFlow initial={invite} onBefore={beforeJoin} onFail={joinFailed}/>}
        {path === 'browse' && <BrowseFlow onSent={requestSent} onSwitch={setPath}/>}
      </motion.section>}
    </AnimatePresence>
  </div></MotionConfig>;
}

function FlowHeading({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return <div className="onboard-flow-heading"><span className="onboard-flow-icon"><Icon size={22}/></span><div><h2>{title}</h2><p className="muted">{text}</p></div>{children}</div>;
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

function JoinFlow({ initial, onBefore, onFail }: { initial: string; onBefore: () => void; onFail: () => void }) {
  const { t, rpc } = useStore();
  const [invite, setInvite] = useState(() => readInvite(initial));
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const canPaste = typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
  const update = (value: string) => { setInvite(readInvite(value)); setError(''); };
  const paste = async () => { try { update(await navigator.clipboard.readText()); } catch { /* Permission denied: the field still accepts Ctrl+V. */ } input.current?.focus(); };
  const complete = invite.valid;
  const wrongShape = !complete && invite.length >= 8;
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!complete) return;
    setBusy(true); setError(''); onBefore();
    try {
      await rpc('accept_invitation', { p_code: invite.code });
      const url = new URL(location.href); url.searchParams.delete('invite'); history.replaceState(null, '', url); sessionStorage.removeItem('kollyan-pending-invite');
    } catch (err) { onFail(); setError((err as Error).message); setBusy(false); }
  };
  return <form className="onboard-join" onSubmit={submit}>
    <FlowHeading icon={KeyRound} title={t('Join with an invite', 'আমন্ত্রণ দিয়ে যোগ দিন')} text={t('Type the code, or paste the whole invite link. We’ll pick out the code for you.', 'কোডটি লিখুন, অথবা পুরো আমন্ত্রণ লিংক পেস্ট করুন। কোডটি আমরা বের করে নেব।')}/>
    <div className={`onboard-code ${complete ? 'is-complete' : wrongShape ? 'is-wrong' : ''}`}>
      <input ref={input} className="invite-code-input" aria-label={t('Invite code or link', 'আমন্ত্রণ কোড বা লিংক')} placeholder="XXXX-XXXX" value={invite.code} onChange={e => update(e.target.value)} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false}/>
      {canPaste && <Button type="button" variant="secondary" onClick={paste}><ClipboardPaste size={16}/>{t('Paste', 'পেস্ট')}</Button>}
    </div>
    <div className="onboard-code-meter" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i} className={i < invite.length ? (wrongShape ? 'is-wrong' : 'is-on') : ''}/>)}</div>
    <p className="onboard-code-status" aria-live="polite">
      {invite.fromLink && <span className="soft-badge"><Link2 size={13}/>{t('Code taken from your link', 'লিংক থেকে কোড নেওয়া হয়েছে')}</span>}
      {complete ? <span className="onboard-code-ok"><Check size={15}/>{t('Looks good. Press Join to get in.', 'ঠিক আছে। যোগ দিতে Join চাপুন।')}</span>
        : wrongShape ? <span className="onboard-code-wrong">{/[01IO]/.test(invite.code) && invite.length === 8 ? t('Invite codes never use 0, 1, I or O. Check for look-alike characters.', 'আমন্ত্রণ কোডে কখনো 0, 1, I বা O থাকে না। একই রকম দেখতে অক্ষরগুলো মিলিয়ে নিন।') : t('Invite codes are 8 characters, like 7KQ2-MX4P. Check that you copied the whole code and nothing extra.', 'আমন্ত্রণ কোড ৮ অক্ষরের, যেমন 7KQ2-MX4P। পুরো কোডটি ঠিকঠাক কপি হয়েছে কিনা দেখুন।')}</span>
        : <span className="muted">{t(`${invite.length} of 8 characters`, `৮টির মধ্যে ${invite.length}টি অক্ষর`)}</span>}
    </p>
    {error && <ErrorMessage error={error} onDismiss={() => setError('')}/>}
    <div className="onboard-stage-actions"><Button disabled={busy || !complete}>{busy ? t('Joining…', 'যোগ দেওয়া হচ্ছে…') : t('Join community', 'কমিউনিটিতে যোগ দিন')}<ArrowRight size={16}/></Button></div>
    <ol className="onboard-howto" aria-label={t('Where invite codes come from', 'আমন্ত্রণ কোড কোথা থেকে আসে')}>
      <li><span>1</span>{t('Your admin opens Fund settings', 'অ্যাডমিন তহবিল সেটিংস খোলেন')}</li>
      <li><span>2</span>{t('They share a code or link with you', 'তিনি আপনাকে কোড বা লিংক পাঠান')}</li>
      <li><span>3</span>{t('You paste it here and you’re in', 'আপনি এখানে পেস্ট করলেই যোগ হয়ে যাবেন')}</li>
    </ol>
  </form>;
}

function BrowseFlow({ onSent, onSwitch }: { onSent: (name: string) => void; onSwitch: (path: Path) => void }) {
  const { t, demo } = useStore();
  const [search, setSearch] = useState(''); const [category, setCategory] = useState('all');
  const [groups, setGroups] = useState<PublicGroup[]>([]); const [searching, setSearching] = useState(!demo);
  const [error, setError] = useState(''); const [join, setJoin] = useState<PublicGroup | null>(null);
  useEffect(() => {
    if (demo) return; let alive = true; setSearching(true);
    const timer = setTimeout(() => { fundRequest<PublicGroup[]>('rpc', { name: 'discover_groups', args: { p_search: search, p_category: category } }).then(data => { if (!alive) return; setSearching(false); setError(''); setGroups(data || []); }, (e: Error) => { if (!alive) return; setSearching(false); setError(e.message); }); }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [search, category, demo]);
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
        : !searching && <Empty title={demo ? t('Public communities appear when connected', 'সংযোগের পর পাবলিক কমিউনিটি দেখা যাবে') : t('No communities match', 'কোনো কমিউনিটি মেলেনি')} text={t('Try another search, or start your own community instead.', 'অন্যভাবে খুঁজুন, অথবা নিজেই একটি কমিউনিটি শুরু করুন।')} action={<Button variant="secondary" onClick={() => onSwitch('create')}><Plus size={16}/>{t('Start a community', 'কমিউনিটি শুরু করুন')}</Button>}/>}
    </div>
    {join && <JoinGroup group={join} onClose={() => setJoin(null)} onSent={() => onSent(join.name)}/>}
  </div>;
}
