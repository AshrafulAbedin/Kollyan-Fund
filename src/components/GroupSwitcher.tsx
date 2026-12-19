import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown, House, Plus } from 'lucide-react';
import type { Group } from '../lib/domain';
import { useStore } from '../lib/store';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();

/** Themed family-group switcher replacing the native <select> in the sidebar. */
export function GroupSwitcher({ groups, onSelect, onDiscover }: { groups: Group[]; onSelect: (id: string) => void; onDiscover: () => void }) {
  const { t, data, userId, group } = useStore();
  const roleOf = (id: string) => data.memberships.find(m => m.group_id === id && m.user_id === userId)?.role;
  const current = group?.name || t('Choose a group', 'গ্রুপ নির্বাচন');
  return <Dropdown.Root>
    <Dropdown.Trigger asChild>
      <button type="button" data-tour="group-switcher" className="group-selector group-switcher-trigger" aria-label={`${t('Selected group', 'নির্বাচিত গ্রুপ')}: ${current}`}>
        <span className="group-home"><House size={18}/></span>
        <span className="group-switcher-copy">
          <span className="group-switcher-label">{t('YOUR FAMILY GROUP', 'আপনার পারিবারিক গ্রুপ')}</span>
          <strong>{current}</strong>
        </span>
        <ChevronDown size={16} className="group-switcher-chevron"/>
      </button>
    </Dropdown.Trigger>
    <Dropdown.Portal>
      <Dropdown.Content className="group-switcher-menu" align="start" sideOffset={12} collisionPadding={12}>
        <div className="group-switcher-heading">{t('Switch family group', 'পারিবারিক গ্রুপ বদলান')}</div>
        {groups.length ? <Dropdown.RadioGroup value={group?.id || ''} onValueChange={onSelect}>
          {groups.map(g => <Dropdown.RadioItem key={g.id} value={g.id} className="group-switcher-item">
            <span className="group-switcher-monogram" aria-hidden="true">{initials(g.name)}</span>
            <span className="group-switcher-item-copy">
              <strong>{g.name}</strong>
              <small>{roleOf(g.id) === 'host' ? t('Host', 'হোস্ট') : roleOf(g.id) === 'admin' ? t('Admin', 'অ্যাডমিন') : t('Member', 'সদস্য')} · {g.is_public ? t('Public', 'পাবলিক') : t('Private', 'প্রাইভেট')}</small>
            </span>
            <Dropdown.ItemIndicator className="group-switcher-check"><Check size={16} strokeWidth={2.5}/></Dropdown.ItemIndicator>
          </Dropdown.RadioItem>)}
        </Dropdown.RadioGroup> : <p className="group-switcher-empty">{t('You have not joined a group yet.', 'আপনি এখনো কোনো গ্রুপে যোগ দেননি।')}</p>}
        <Dropdown.Separator className="group-switcher-separator"/>
        <Dropdown.Item className="group-switcher-item group-switcher-action" onSelect={onDiscover}>
          <span className="group-switcher-monogram group-switcher-plus" aria-hidden="true"><Plus size={16}/></span>
          <span className="group-switcher-item-copy"><strong>{t('Find or create a group', 'গ্রুপ খুঁজুন বা তৈরি করুন')}</strong></span>
        </Dropdown.Item>
      </Dropdown.Content>
    </Dropdown.Portal>
  </Dropdown.Root>;
}
