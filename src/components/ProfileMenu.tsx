import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { ChevronRight, Compass, Route, Settings2, UserRound, Users } from 'lucide-react';
import { useStore } from '../lib/store';

export function ProfileMenu({ navigate, onTour }: { navigate: (page: string) => void; onTour?: () => void }) {
  const { t, demo, user } = useStore();
  const initials = demo ? 'D' : user?.email?.slice(0, 1).toUpperCase() || 'K';
  const items = [
    { id: 'discover', label: t('My groups', 'আমার গ্রুপ'), description: t('Your people & shared funds', 'আপনার মানুষ ও যৌথ তহবিল'), icon: Users },
    { id: 'preferences', label: t('Settings', 'সেটিংস'), description: t('Language, appearance & prayer preferences', 'ভাষা, থিম ও নামাজের পছন্দ'), icon: Settings2 },
    { id: 'tools', label: t('Tools & Emergency', 'টুলস ও জরুরি সেবা'), description: t('Salah, Qibla & nearby places', 'নামাজ, কিবলা ও কাছের স্থান'), icon: Compass },
    { id: 'account', label: t('Account', 'অ্যাকাউন্ট'), description: t('Google account & sign out', 'Google অ্যাকাউন্ট ও সাইন আউট'), icon: UserRound },
  ];
  return <Dropdown.Root>
    <Dropdown.Trigger asChild>
      <button data-tour="profile" className="topbar-avatar profile-trigger" aria-label={t('Open profile menu', 'প্রোফাইল মেনু খুলুন')} title={t('Your profile', 'আপনার প্রোফাইল')}>{initials}</button>
    </Dropdown.Trigger>
    <Dropdown.Portal>
      <Dropdown.Content className="profile-menu" side="bottom" align="end" sideOffset={10} collisionPadding={12}>
        <Dropdown.Label className="profile-menu-heading"><span className="avatar">{initials}</span><span><strong>{demo ? t('Demo account', 'ডেমো অ্যাকাউন্ট') : user?.email?.split('@')[0]}</strong><small>{demo ? t('Explore your personal space', 'আপনার ব্যক্তিগত জায়গা দেখুন') : user?.email}</small></span></Dropdown.Label>
        <Dropdown.Separator className="profile-menu-separator"/>
        {items.map(item => <Dropdown.Item className="profile-menu-item" key={item.id} onSelect={() => navigate(item.id)}>
          <span className="profile-menu-icon"><item.icon size={19}/></span>
          <span><strong>{item.label}</strong><small>{item.description}</small></span><ChevronRight size={15}/>
        </Dropdown.Item>)}
        {onTour && <><Dropdown.Separator className="profile-menu-separator"/><Dropdown.Item className="profile-menu-item" onSelect={onTour}>
          <span className="profile-menu-icon"><Route size={19}/></span>
          <span><strong>{t('Take the tour', 'পরিচিতি দেখুন')}</strong><small>{t('A one-minute walk through the app', 'এক মিনিটে অ্যাপটি ঘুরে দেখুন')}</small></span><ChevronRight size={15}/>
        </Dropdown.Item></>}
      </Dropdown.Content>
    </Dropdown.Portal>
  </Dropdown.Root>;
}
