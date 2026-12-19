import { useEffect, useState } from 'react';
import { Bell, FileChartColumn, FileText, House, LayoutGrid, ReceiptText, Menu, Moon, PartyPopper, Settings2, ShieldCheck, Sparkles, Sun, UserRound, Users, X } from 'lucide-react';
import { useStore } from './lib/store';
import { GroupSwitcher } from './components/GroupSwitcher';
import { AsciiBackdrop } from './components/AsciiBackdrop';
import { PageReveal } from './components/PageReveal';
import { Dashboard } from './pages/Dashboard';
import { SharedFiles, Families, Reports, Transactions } from './pages/FundPages';
import { Discovery, Settings } from './pages/Groups';
import { Auth } from './pages/Auth';
import { Account } from './pages/Account';
import { Preferences } from './pages/Preferences';
import { Tools } from './pages/Tools';
import { ProfileMenu } from './components/ProfileMenu';
import { Onboarding, requestKey, tourKey } from './components/Onboarding';
import { Tour } from './components/Tour';
import type { TourStep } from './components/Tour';
import { Button, Empty, ErrorMessage, Loading, Modal } from './components/ui';
import { dateLabel } from './lib/domain';
const navItems = [
  { id: 'dashboard', en: 'Dashboard', bn: 'ড্যাশবোর্ড', icon: LayoutGrid },
  { id: 'transactions', en: 'Expense', bn: 'খরচ', icon: ReceiptText },
  { id: 'families', en: 'Our families', bn: 'আমাদের পরিবার', icon: Users },
  { id: 'shared', en: 'Files & photos', bn: 'ফাইল ও ছবি', icon: FileText },
  { id: 'reports', en: 'Reports', bn: 'প্রতিবেদন', icon: FileChartColumn },
];
const navTour: Record<string, [string, string]> = {
  dashboard: ['Your fund at a glance: the total balance, what came in this month and how many families have contributed.', 'এক নজরে আপনার তহবিল: মোট ব্যালেন্স, এই মাসে কত জমা হলো এবং কতগুলো পরিবার চাঁদা দিয়েছে।'],
  transactions: ['Record what the fund spends, or what was spent on behalf of a family.', 'তহবিলের খরচ, বা কোনো পরিবারের পক্ষে করা খরচ এখানে রেকর্ড করুন।'],
  families: ['Every family in the community, and who has paid for each month.', 'কমিউনিটির সব পরিবার, এবং কে কোন মাসের চাঁদা দিয়েছে।'],
  shared: ['Receipts, documents and photos, kept in one place for everyone.', 'রসিদ, নথি ও ছবি, সবার জন্য এক জায়গায়।'],
  reports: ['Monthly and yearly summaries, ready to share or print.', 'মাসিক ও বার্ষিক হিসাব, শেয়ার বা প্রিন্টের জন্য প্রস্তুত।'],
};
export default function App() {
  const { t, language, setLanguage, data, loading, error, success, demo, user, userId, group, select, isAdmin, isHost, memberView, setMemberView, exitDemo, rpc, refresh } = useStore();
  const [page, setPage] = useState(new URLSearchParams(location.search).has('invite') || sessionStorage.getItem('kollyan-pending-invite') ? 'discover' : 'dashboard');
  useEffect(() => { const code = new URLSearchParams(location.search).get('invite'); if (code) sessionStorage.setItem('kollyan-pending-invite', code); }, []); const [mobileMenu, setMobileMenu] = useState(false); const [notifications, setNotifications] = useState(false); const [noticeError, setNoticeError] = useState(''); const [tourOpen, setTourOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('kollyan-theme') === 'dark' || (!localStorage.getItem('kollyan-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); document.documentElement.lang = language; localStorage.setItem('kollyan-theme', dark ? 'dark' : 'light'); }, [dark, language]);
  useEffect(() => { if (mobileMenu) { const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileMenu(false); }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); } }, [mobileMenu]);
  const navigate = (id: string) => { setPage(id); setMobileMenu(false); window.scrollTo({ top: 0, behavior: 'instant' }); };
  const notices = data.notifications.filter(n => n.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)); const unread = notices.filter(n => !n.is_read).length;
  // The tab shows unread notifications: a red dot on the icon and the count in the title.
  useEffect(() => {
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', unread ? '/favicon-alert.svg' : '/favicon.svg');
    document.title = `${unread ? `(${unread}) ` : ''}Kollyan Fund · ${t('Together, for each other', 'একসাথে, একে অপরের জন্য')}`;
  }, [unread, language]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = data.groups.filter(g => data.memberships.some(m => m.group_id === g.id && m.user_id === userId));
  // Someone who belongs to no community yet gets the focused first-run screen instead of an empty workspace.
  const onboarding = !loading && !error && groups.length === 0;
  useEffect(() => {
    if (!group || loading || !userId) return;
    localStorage.removeItem(requestKey(userId));
    if (localStorage.getItem(tourKey(userId)) === 'pending') { localStorage.removeItem(tourKey(userId)); setTourOpen(true); }
  }, [group?.id, loading, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeTour = () => { setTourOpen(false); setMobileMenu(false); localStorage.setItem(tourKey(userId), 'done'); };
  const tourSteps: TourStep[] = group ? [
    { id: 'welcome', icon: PartyPopper, celebrate: true, title: t(`You’re in ${group.name}!`, `আপনি এখন ${group.name}-এ!`), text: isHost ? t('You’re the host of this community. Take a one-minute look around so you know where everything lives.', 'আপনি এই কমিউনিটির হোস্ট। কোথায় কী আছে জানতে এক মিনিটে চারপাশটা ঘুরে দেখুন।') : isAdmin ? t('You’re an admin of this community. Take a one-minute look around so you know where everything lives.', 'আপনি এই কমিউনিটির একজন অ্যাডমিন। কোথায় কী আছে জানতে এক মিনিটে চারপাশটা ঘুরে দেখুন।') : t('Welcome aboard. An admin will link you to your family soon. Meanwhile, here’s a one-minute look around.', 'স্বাগতম। শিগগিরই একজন অ্যাডমিন আপনাকে আপনার পরিবারের সাথে যুক্ত করবেন। ততক্ষণ এক মিনিটে চারপাশটা দেখে নিন।') },
    { id: 'switcher', target: 'group-switcher', sidebar: true, icon: House, title: t('Your community', 'আপনার কমিউনিটি'), text: t('The community you’re working in shows here. Belong to more than one? Switch between them, or find another one, from this menu.', 'যে কমিউনিটিতে কাজ করছেন তা এখানে দেখায়। একাধিক কমিউনিটিতে থাকলে এই মেনু থেকে বদলাতে বা নতুন খুঁজতে পারবেন।') },
    ...navItems.map(item => ({ id: item.id, target: `nav-${item.id}`, sidebar: true, icon: item.icon, title: t(item.en, item.bn), text: t(...navTour[item.id]), action: t(`Click “${item.en}” to open it.`, `খুলতে “${item.bn}”-এ ক্লিক করুন।`) })),
    ...(isAdmin ? [{ id: 'settings', target: 'nav-settings', sidebar: true, icon: Settings2, title: t('Fund settings', 'তহবিল সেটিংস'), text: t('Only admins see this. Set contribution amounts, manage members and create invite codes for new people.', 'শুধু অ্যাডমিনরা এটি দেখেন। চাঁদার পরিমাণ ঠিক করুন, সদস্য পরিচালনা করুন এবং নতুনদের জন্য আমন্ত্রণ কোড তৈরি করুন।'), action: t('Click “Fund settings” to open it.', 'খুলতে “তহবিল সেটিংস”-এ ক্লিক করুন।') }] : []),
    { id: 'notifications', target: 'notifications', icon: Bell, title: t('Notifications', 'বিজ্ঞপ্তি'), text: t('Join requests, approvals and updates land here. The number shows how many are unread.', 'যোগদানের আবেদন, অনুমোদন ও নতুন খবর এখানে আসে। সংখ্যাটি দেখায় কতগুলো পড়া হয়নি।') },
    { id: 'profile', target: 'profile', icon: UserRound, title: t('Your profile menu', 'আপনার প্রোফাইল মেনু'), text: t('Language and appearance, prayer times and Qibla, your account, and this tour if you want to see it again.', 'ভাষা ও থিম, নামাজের সময় ও কিবলা, আপনার অ্যাকাউন্ট, আর চাইলে এই পরিচিতি আবার দেখার সুযোগ।') },
    { id: 'done', icon: Sparkles, celebrate: true, title: t('You’re all set!', 'সব প্রস্তুত!'), text: isAdmin ? t('A good first step: add the families in your community from “Our families”, then share an invite code from Fund settings.', 'প্রথম কাজ: “আমাদের পরিবার” থেকে কমিউনিটির পরিবারগুলো যোগ করুন, তারপর তহবিল সেটিংস থেকে আমন্ত্রণ কোড শেয়ার করুন।') : t('Check the Dashboard any time to see the fund’s balance and this month’s contributions.', 'তহবিলের ব্যালেন্স ও এই মাসের চাঁদা দেখতে যেকোনো সময় ড্যাশবোর্ড খুলুন।') },
  ] : [];
  if (!demo && !user && !loading) return <><div className="auth-utilities"><Button variant="ghost" onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}>{language === 'en' ? 'বাংলা' : 'English'}</Button><button className="icon-button" aria-label={t('Toggle color theme', 'রঙের থিম পরিবর্তন')} onClick={() => setDark(!dark)}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button></div><Auth/></>;
  const content = page === 'tools' ? <Tools/> : page === 'account' ? <Account/> : page === 'preferences' ? <Preferences dark={dark} onThemeChange={setDark}/> : loading ? <Loading/> : error ? <ErrorMessage page error={error} onRetry={refresh}/> : onboarding ? <Onboarding navigate={navigate}/> : !group || page === 'discover' ? <Discovery navigate={navigate}/> : page === 'dashboard' || page === 'contributions' ? <Dashboard navigate={navigate}/> : page === 'transactions' ? <Transactions/> : page === 'families' ? <Families/> : page === 'shared' || page === 'documents' || page === 'gallery' ? <SharedFiles/> : page === 'reports' ? <Reports/> : <Settings/>;
  return <div className={`app-shell ${onboarding ? 'app-shell-onboarding' : ''}`}><AsciiBackdrop dark={dark}/><a href="#main-content" className="skip-link">{t('Skip to content', 'মূল বিষয়বস্তুতে যান')}</a>{!onboarding && <>{mobileMenu && <button className="sidebar-scrim" aria-label={t('Close navigation', 'নেভিগেশন বন্ধ করুন')} onClick={() => setMobileMenu(false)}/>}
  <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}><a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('dashboard'); }}><span className="brand-mark">k<span>•</span></span><span>Kollyan Fund<small>{t('TOGETHER, FOR EACH OTHER', 'একসাথে, একে অপরের জন্য')}</small></span></a><button className="sidebar-close icon-button" aria-label={t('Close navigation', 'নেভিগেশন বন্ধ করুন')} onClick={() => setMobileMenu(false)}><X size={19}/></button>
  <GroupSwitcher groups={groups} onSelect={id => { select(id); navigate('dashboard'); }} onDiscover={() => navigate('discover')}/>
  <div className="nav-label">{t('WORKSPACE', 'কর্মক্ষেত্র')}</div><nav aria-label={t('Main navigation', 'মূল নেভিগেশন')}>{navItems.map(item => <button key={item.id} data-tour={`nav-${item.id}`} className={`nav-item ${page === item.id && group ? 'nav-active' : ''}`} disabled={!group} onClick={() => navigate(item.id)} aria-current={page === item.id ? 'page' : undefined}><item.icon size={19} strokeWidth={1.7}/><span>{t(item.en, item.bn)}</span></button>)}<div className="nav-divider"/>{isAdmin && <button data-tour="nav-settings" className={`nav-item ${page === 'settings' ? 'nav-active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={19}/>{t('Fund settings', 'তহবিল সেটিংস')}</button>}</nav>
  </aside></>}
  <div className="main-shell"><header className="topbar"><div className="topbar-group">{onboarding ? <a className="onboard-brand" href="#" onClick={e => { e.preventDefault(); navigate('dashboard'); }}><span className="brand-mark">k<span>•</span></span><span>Kollyan Fund<small>{t('Getting started', 'শুরু করা')}</small></span></a> : <><button className="mobile-menu icon-button" aria-label={t('Open navigation', 'নেভিগেশন খুলুন')} aria-expanded={mobileMenu} onClick={() => setMobileMenu(true)}><Menu size={21}/></button><span className="breadcrumb-icon"><House size={17}/></span><span className="topbar-group-name">{group?.name || t('Your community', 'আপনার কমিউনিটি')}</span>{group && <span className="private-label"><ShieldCheck size={12}/>{group.is_public ? t('Public group', 'পাবলিক গ্রুপ') : t('Private group', 'প্রাইভেট গ্রুপ')}</span>}</>}</div><div className="topbar-actions"><button className="theme-switch" aria-label={dark ? t('Switch to light mode', 'হালকা থিমে যান') : t('Switch to dark mode', 'গাঢ় থিমে যান')} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}<span>{dark ? t('Light', 'হালকা') : t('Dark', 'গাঢ়')}</span></button><button data-tour="notifications" className="icon-button notification-button" aria-label={`${t('Notifications', 'বিজ্ঞপ্তি')} (${unread})`} onClick={() => setNotifications(true)}><Bell size={19}/>{unread > 0 && <span className="notification-count">{unread}</span>}</button><ProfileMenu navigate={navigate} onTour={group ? () => { navigate('dashboard'); setTourOpen(true); } : undefined}/></div></header>
  {demo && <div className="demo-banner"><span><span className="demo-pill">{t('DEMO', 'ডেমো')}</span>{t('A sample fund to explore. Changes stay on this device.', 'ঘুরে দেখার জন্য নমুনা তহবিল। পরিবর্তন এই ডিভাইসেই থাকে।')}</span><div><button onClick={() => setMemberView(!memberView)}>{memberView ? t('View as admin', 'অ্যাডমিন হিসেবে দেখুন') : t('View as member', 'সদস্য হিসেবে দেখুন')}</button><button onClick={exitDemo}>{t('Connect & sign in', 'সংযোগ ও সাইন ইন')} <span aria-hidden="true">↗</span></button></div></div>}
  {success && <div className="save-toast" role="status"><ShieldCheck size={17}/>{success}</div>}<PageReveal id="main-content" className="main-content" key={`${userId}-${group?.id}-${page}`} tabIndex={-1}>{content}</PageReveal></div>
  {tourOpen && group && <Tour steps={tourSteps} onClose={closeTour} onStep={step => setMobileMenu(!!step.sidebar && window.matchMedia('(max-width: 760px)').matches)}/>}
  {notifications && <Modal title={t('Notifications', 'বিজ্ঞপ্তি')} onClose={() => setNotifications(false)}>{noticeError && <ErrorMessage error={noticeError}/>} {notices.length ? <><Button variant="secondary" onClick={async () => { try { await rpc('mark_notifications_read', {}); } catch (e) { setNoticeError((e as Error).message); } }}>{t('Mark all as read', 'সব পড়া হয়েছে')}</Button><div className="notifications-list">{notices.map(n => <div className={`notification ${n.is_read ? '' : 'notification-unread'}`} key={n.id}><strong>{n.kind === 'join_request' ? t('New group join request', 'নতুন যোগদানের আবেদন') : n.kind === 'approved' ? t('Your join request was approved', 'আপনার আবেদন অনুমোদিত হয়েছে') : t('Your join request was declined', 'আপনার আবেদন প্রত্যাখ্যান হয়েছে')}</strong><small>{dateLabel(n.created_at, language)}</small></div>)}</div></> : <Empty title={t('You’re all caught up', 'সব দেখা হয়ে গেছে')} text={t('Group requests and updates will appear here.', 'গ্রুপের আবেদন ও নতুন খবর এখানে আসবে।')}/>}</Modal>}</div>;
}
