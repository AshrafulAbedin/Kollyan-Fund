import { useEffect, useState } from 'react';
import { Bell, FileChartColumn, FileText, House, LayoutGrid, ReceiptText, Menu, Moon, Settings2, ShieldCheck, Sun, Users, X } from 'lucide-react';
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
import { Button, Empty, ErrorMessage, Loading, Modal } from './components/ui';
import { dateLabel } from './lib/domain';
const navItems = [
  { id: 'dashboard', en: 'Dashboard', bn: 'ড্যাশবোর্ড', icon: LayoutGrid },
  { id: 'transactions', en: 'Expense', bn: 'খরচ', icon: ReceiptText },
  { id: 'families', en: 'Our families', bn: 'আমাদের পরিবার', icon: Users },
  { id: 'shared', en: 'Files & photos', bn: 'ফাইল ও ছবি', icon: FileText },
  { id: 'reports', en: 'Reports', bn: 'প্রতিবেদন', icon: FileChartColumn },
];
export default function App() {
  const { t, language, setLanguage, data, loading, error, success, demo, user, userId, group, select, isAdmin, memberView, setMemberView, exitDemo, rpc, refresh } = useStore();
  const [page, setPage] = useState(new URLSearchParams(location.search).has('invite') || sessionStorage.getItem('kollyan-pending-invite') ? 'discover' : 'dashboard');
  useEffect(() => { const code = new URLSearchParams(location.search).get('invite'); if (code) sessionStorage.setItem('kollyan-pending-invite', code); }, []); const [mobileMenu, setMobileMenu] = useState(false); const [notifications, setNotifications] = useState(false); const [noticeError, setNoticeError] = useState('');
  const [dark, setDark] = useState(() => localStorage.getItem('kollyan-theme') === 'dark' || (!localStorage.getItem('kollyan-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches));
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); document.documentElement.lang = language; localStorage.setItem('kollyan-theme', dark ? 'dark' : 'light'); }, [dark, language]);
  useEffect(() => { if (mobileMenu) { const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileMenu(false); }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); } }, [mobileMenu]);
  const navigate = (id: string) => { setPage(id); setMobileMenu(false); window.scrollTo({ top: 0, behavior: 'instant' }); };
  const notices = data.notifications.filter(n => n.user_id === userId).sort((a, b) => b.created_at.localeCompare(a.created_at)); const unread = notices.filter(n => !n.is_read).length;
  const groups = data.groups.filter(g => data.memberships.some(m => m.group_id === g.id && m.user_id === userId));
  if (!demo && !user && !loading) return <><div className="auth-utilities"><Button variant="ghost" onClick={() => setLanguage(language === 'en' ? 'bn' : 'en')}>{language === 'en' ? 'বাংলা' : 'English'}</Button><button className="icon-button" aria-label={t('Toggle color theme', 'রঙের থিম পরিবর্তন')} onClick={() => setDark(!dark)}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button></div><Auth/></>;
  const content = page === 'tools' ? <Tools/> : page === 'account' ? <Account/> : page === 'preferences' ? <Preferences dark={dark} onThemeChange={setDark}/> : loading ? <Loading/> : error ? <div className="panel error-panel"><ErrorMessage error={error}/><Button onClick={refresh}>{t('Try again', 'আবার চেষ্টা করুন')}</Button></div> : !group || page === 'discover' ? <Discovery navigate={navigate}/> : page === 'dashboard' || page === 'contributions' ? <Dashboard navigate={navigate}/> : page === 'transactions' ? <Transactions/> : page === 'families' ? <Families/> : page === 'shared' || page === 'documents' || page === 'gallery' ? <SharedFiles/> : page === 'reports' ? <Reports/> : <Settings/>;
  return <div className="app-shell"><AsciiBackdrop dark={dark}/><a href="#main-content" className="skip-link">{t('Skip to content', 'মূল বিষয়বস্তুতে যান')}</a>{mobileMenu && <button className="sidebar-scrim" aria-label={t('Close navigation', 'নেভিগেশন বন্ধ করুন')} onClick={() => setMobileMenu(false)}/>}
  <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}><a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('dashboard'); }}><span className="brand-mark">k<span>•</span></span><span>Kollyan Fund<small>{t('TOGETHER, FOR EACH OTHER', 'একসাথে, একে অপরের জন্য')}</small></span></a><button className="sidebar-close icon-button" aria-label={t('Close navigation', 'নেভিগেশন বন্ধ করুন')} onClick={() => setMobileMenu(false)}><X size={19}/></button>
  <GroupSwitcher groups={groups} onSelect={id => { select(id); navigate('dashboard'); }} onDiscover={() => navigate('discover')}/>
  <div className="nav-label">{t('WORKSPACE', 'কর্মক্ষেত্র')}</div><nav aria-label={t('Main navigation', 'মূল নেভিগেশন')}>{navItems.map(item => <button key={item.id} className={`nav-item ${page === item.id && group ? 'nav-active' : ''}`} disabled={!group} onClick={() => navigate(item.id)} aria-current={page === item.id ? 'page' : undefined}><item.icon size={19} strokeWidth={1.7}/><span>{t(item.en, item.bn)}</span></button>)}<div className="nav-divider"/>{isAdmin && <button className={`nav-item ${page === 'settings' ? 'nav-active' : ''}`} onClick={() => navigate('settings')}><Settings2 size={19}/>{t('Fund settings', 'তহবিল সেটিংস')}</button>}</nav>
  </aside>
  <div className="main-shell"><header className="topbar"><div className="topbar-group"><button className="mobile-menu icon-button" aria-label={t('Open navigation', 'নেভিগেশন খুলুন')} aria-expanded={mobileMenu} onClick={() => setMobileMenu(true)}><Menu size={21}/></button><span className="breadcrumb-icon"><House size={17}/></span><span className="topbar-group-name">{group?.name || t('Your community', 'আপনার কমিউনিটি')}</span>{group && <span className="private-label"><ShieldCheck size={12}/>{group.is_public ? t('Public group', 'পাবলিক গ্রুপ') : t('Private group', 'প্রাইভেট গ্রুপ')}</span>}</div><div className="topbar-actions"><button className="theme-switch" aria-label={dark ? t('Switch to light mode', 'হালকা থিমে যান') : t('Switch to dark mode', 'গাঢ় থিমে যান')} onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}<span>{dark ? t('Light', 'হালকা') : t('Dark', 'গাঢ়')}</span></button><button className="icon-button notification-button" aria-label={`${t('Notifications', 'বিজ্ঞপ্তি')} (${unread})`} onClick={() => setNotifications(true)}><Bell size={19}/>{unread > 0 && <span className="notification-count">{unread}</span>}</button><ProfileMenu navigate={navigate}/></div></header>
  {demo && <div className="demo-banner"><span><span className="demo-pill">{t('DEMO', 'ডেমো')}</span>{t('A sample fund to explore. Changes stay on this device.', 'ঘুরে দেখার জন্য নমুনা তহবিল। পরিবর্তন এই ডিভাইসেই থাকে।')}</span><div><button onClick={() => setMemberView(!memberView)}>{memberView ? t('View as admin', 'অ্যাডমিন হিসেবে দেখুন') : t('View as member', 'সদস্য হিসেবে দেখুন')}</button><button onClick={exitDemo}>{t('Connect & sign in', 'সংযোগ ও সাইন ইন')} <span aria-hidden="true">↗</span></button></div></div>}
  {success && <div className="save-toast" role="status"><ShieldCheck size={17}/>{success}</div>}<PageReveal id="main-content" className="main-content" key={`${userId}-${group?.id}-${page}`} tabIndex={-1}>{content}</PageReveal></div>
  {notifications && <Modal title={t('Notifications', 'বিজ্ঞপ্তি')} onClose={() => setNotifications(false)}>{noticeError && <ErrorMessage error={noticeError}/>} {notices.length ? <><Button variant="secondary" onClick={async () => { try { await rpc('mark_notifications_read', {}); } catch (e) { setNoticeError((e as Error).message); } }}>{t('Mark all as read', 'সব পড়া হয়েছে')}</Button><div className="notifications-list">{notices.map(n => <div className={`notification ${n.is_read ? '' : 'notification-unread'}`} key={n.id}><strong>{n.kind === 'join_request' ? t('New group join request', 'নতুন যোগদানের আবেদন') : n.kind === 'approved' ? t('Your join request was approved', 'আপনার আবেদন অনুমোদিত হয়েছে') : t('Your join request was declined', 'আপনার আবেদন প্রত্যাখ্যান হয়েছে')}</strong><small>{dateLabel(n.created_at, language)}</small></div>)}</div></> : <Empty title={t('You’re all caught up', 'সব দেখা হয়ে গেছে')} text={t('Group requests and updates will appear here.', 'গ্রুপের আবেদন ও নতুন খবর এখানে আসবে।')}/>}</Modal>}</div>;
}
