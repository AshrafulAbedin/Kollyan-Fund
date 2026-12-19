import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { live, initializeAuth, fundRequest, uploadAsset, fileUrl, SIGNED_OUT_EVENT } from './api';
import type { AppUser as User } from './api';
import { rememberAccount } from './accounts';
import { DEMO_USER, readDemo, saveDemo } from './demo';
import { emptyData, INVITE_TIME_FRAMES, planPaymentRange, randomInviteCode, safeUrl, today, validateFile, validatePayment } from './domain';
import type { Asset, FundData, Group, Language, Membership, Payment } from './domain';
const tableMap = { groups: 'groups', memberships: 'memberships', families: 'families', payments: 'payments', entries: 'entries', assets: 'assets', requests: 'join_requests', invitations: 'invitations', notifications: 'notifications' } as const;
type Table = keyof typeof tableMap;
type Values = Record<string, unknown>;
type Context = {
  data: FundData; loading: boolean; error: string | null; demo: boolean; user: User | null; userId: string; success: string;
  language: Language; setLanguage: (value: Language) => void; t: (en: string, bn: string) => string;
  selectedId: string; select: (id: string) => void; group?: Group; isAdmin: boolean; isHost: boolean; memberView: boolean; setMemberView: (v: boolean) => void;
  save: (table: Table, values: Values, id?: string) => Promise<void>; remove: (table: Table, id: string) => Promise<void>;
  rpc: (name: string, args: Values) => Promise<unknown>; upload: (file: File, kind: Asset['kind'], title: string) => Promise<void>;
  assetUrl: (asset: Asset) => Promise<string>; refresh: () => void; enterDemo: () => void; exitDemo: () => void;
  
};
const AppContext = createContext<Context | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [demo, setDemo] = useState(!live || sessionStorage.getItem('kollyan-demo') === 'true');
  const [user, setUser] = useState<User | null>(null); const [authReady, setAuthReady] = useState(!live);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeIdentity = useRef<string | null>(null);
  const [language, setLanguageState] = useState<Language>(localStorage.getItem('kollyan-language') === 'bn' ? 'bn' : 'en');
  const [selectedId, setSelectedId] = useState(localStorage.getItem('kollyan-group') || '');
  const [memberView, setMemberView] = useState(false);
  const [success, setSuccess] = useState('');
  const notifySaved = () => setSuccess(`${Date.now()}:${language === 'en' ? 'Changes saved successfully.' : 'পরিবর্তন সফলভাবে সংরক্ষিত হয়েছে।'}`);
  useEffect(() => { if (!success) return; const timeout = setTimeout(() => setSuccess(''), 3500); return () => clearTimeout(timeout); }, [success]);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const update = (next: User | null) => {
      if (!alive) return;
      const nextIdentity = next?.id || null;
      if (activeIdentity.current !== nextIdentity) {
        activeIdentity.current = nextIdentity; setSelectedId(''); queryClient.clear();
      }
      setUser(next);
      if (next) {
        try { rememberAccount(next); } catch { /* Optional labels. */ }
        setDemo(false); sessionStorage.removeItem('kollyan-demo');
      }
    };
    // The server ended the session (expired or signed out elsewhere): back to sign-in.
    const signedOut = () => update(null);
    window.addEventListener(SIGNED_OUT_EVENT, signedOut);
    void initializeAuth().then(update).catch(error => { if (alive) setAuthError(error.message); })
      .finally(() => { if (alive) setAuthReady(true); });
    return () => { alive = false; window.removeEventListener(SIGNED_OUT_EVENT, signedOut); };
  }, [queryClient]);
  const userId = demo ? DEMO_USER : user?.id || '';
  const key = demo ? ['fund', 'demo'] : ['fund', userId, selectedId];
  const query = useQuery({ queryKey: key, enabled: demo || (authReady && !!user), refetchInterval: demo ? false : 60_000, refetchIntervalInBackground: false, queryFn: async (): Promise<FundData> => {
    if (demo) return readDemo(); if (!live) return emptyData();
    const result = emptyData();
    // Keyset pagination avoids silent truncation at the API's default row limit.
    const read = async (table: Table, field?: string, value?: string): Promise<unknown[]> => {
      const rows: { id: string }[] = []; let cursor = '';
      for (;;) {
        const page = await fundRequest<{ id: string }[]>('read', { table: tableMap[table], field, value, cursor });
        rows.push(...(page || [])); if (!page || page.length < 500) break; cursor = page[page.length - 1].id;
      }
      return rows;
    };
    result.groups = await read('groups') as FundData['groups'];
    const myMemberships = await read('memberships', 'user_id', userId) as FundData['memberships'];
    const activeId = myMemberships.some(m => m.group_id === selectedId) ? selectedId : myMemberships[0]?.group_id;
    result.memberships = myMemberships;
    result.notifications = await read('notifications', 'user_id', userId) as FundData['notifications'];
    if (activeId) {
      await Promise.all((['families', 'payments', 'entries', 'assets', 'requests', 'invitations'] as Table[]).map(async table => { (result[table] as unknown[]) = await read(table, 'group_id', activeId); }));
      const members = await read('memberships', 'group_id', activeId) as FundData['memberships'];
      result.memberships = [...myMemberships.filter(m => m.group_id !== activeId), ...members];
    }
    return result;
  } });
  const data = query.data || emptyData();
  const myGroups = data.memberships.filter(m => m.user_id === userId).map(m => m.group_id);
  const group = data.groups.find(g => g.id === selectedId && myGroups.includes(g.id));
  useEffect(() => {
    if (!query.data) return;
    const ids = query.data.memberships.filter(m => m.user_id === userId).map(m => m.group_id);
    if (ids.length && !ids.includes(selectedId)) {
      setSelectedId(ids[0]);
      localStorage.setItem('kollyan-group', ids[0]);
    }
  }, [query.data, userId, selectedId]);
  const myRole = group ? data.memberships.find(m => m.group_id === group.id && m.user_id === userId)?.role : undefined;
  // The host keeps every admin permission. "Member view" previews the app without either.
  const isHost = !memberView && myRole === 'host';
  const isAdmin = !memberView && (myRole === 'admin' || myRole === 'host');
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['fund'] }); };

  const mutateDemo = (fn: (copy: FundData) => void) => { const copy = structuredClone(readDemo()); fn(copy); saveDemo(copy); queryClient.setQueryData(key, copy); notifySaved(); };
  const save = async (table: Table, values: Values, id?: string) => {
    if (demo) { if (!isAdmin && table !== 'notifications') throw new Error('ADMIN_ONLY'); mutateDemo(copy => {
      if (table === 'payments') { const f = copy.families.find(f => f.id === values.family_id)!; const g = copy.groups.find(g => g.id === values.group_id)!; validatePayment(f, g, copy.payments, values as unknown as Payment); }
      const rows = copy[table] as unknown as Values[]; const existing = id ? rows.find(r => r.id === id) : undefined;
      if (existing) Object.assign(existing, values); else rows.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...values });
    }); return; }
    if (!live) throw new Error('NOT_CONNECTED');
    const changes = { ...values };
    if (id) { delete changes.group_id; if (table !== 'entries') delete changes.family_id; delete changes.month; delete changes.archived_at; }
    await fundRequest(id ? 'update' : 'insert', { table: tableMap[table], values: changes, id });
    await queryClient.invalidateQueries({ queryKey: ['fund'] }); notifySaved();
  };
  const remove = async (table: Table, id: string) => {
    if (demo) { if (!isAdmin) throw new Error('ADMIN_ONLY'); mutateDemo(copy => { (copy[table] as unknown[]) = copy[table].filter(r => r.id !== id); }); return; }
    if (!live) throw new Error('NOT_CONNECTED');
    // The Worker removes a deleted asset's stored file itself.
    await fundRequest('delete', { table: tableMap[table], id });
    refresh(); notifySaved();
  };
  const rpc = async (name: string, args: Values) => {
    if (!demo) {
      if (!live) throw new Error('NOT_CONNECTED');
      const value = await fundRequest('rpc', { name, args });
      if ((name === 'create_group' || name === 'accept_invitation') && typeof value === 'string') {
        setSelectedId(value);
        localStorage.setItem('kollyan-group', value);
      }
      if (name === 'delete_group') {
        const deletedId = String(args.p_group || '');
        const nextId = data.groups.find(g => g.id !== deletedId && myGroups.includes(g.id))?.id || '';
        if (deletedId === selectedId) {
          setSelectedId(nextId);
          if (nextId) localStorage.setItem('kollyan-group', nextId);
          else localStorage.removeItem('kollyan-group');
        }
        queryClient.removeQueries({ queryKey: ['fund'] });
      } else {
        await queryClient.invalidateQueries({ queryKey: ['fund'] });
      }
      if (name !== 'authorize_annual_report') notifySaved();
      return value;
    }
    if (name === 'create_group') { const id = crypto.randomUUID(); mutateDemo(copy => { copy.groups.push({ id, name: String(args.p_name), description: String(args.p_description || ''), category: args.p_category as Group['category'], is_public: !!args.p_public, contribution: null, monthly_target: null, base_savings: 0, tracking_start: String(args.p_start), created_at: new Date().toISOString() }); copy.memberships.push({ id: crypto.randomUUID(), group_id: id, user_id: DEMO_USER, family_id: null, role: 'host' }); }); setSelectedId(id); localStorage.setItem('kollyan-group', id); return id; }
    if (name === 'delete_group') {
      const targetId = String(args.p_group || '');
      if (!data.memberships.some(m => m.group_id === targetId && m.user_id === DEMO_USER && m.role === 'host') || memberView) throw new Error('HOST_ONLY');
      let nextId = '';
      mutateDemo(copy => {
        copy.notifications = copy.notifications.filter(n => n.group_id !== targetId);
        copy.invitations = copy.invitations.filter(i => i.group_id !== targetId);
        copy.requests = copy.requests.filter(r => r.group_id !== targetId);
        copy.assets = copy.assets.filter(a => a.group_id !== targetId);
        copy.entries = copy.entries.filter(e => e.group_id !== targetId);
        copy.payments = copy.payments.filter(p => p.group_id !== targetId);
        copy.memberships = copy.memberships.filter(m => m.group_id !== targetId);
        copy.families = copy.families.filter(f => f.group_id !== targetId);
        copy.groups = copy.groups.filter(g => g.id !== targetId);
        nextId = copy.groups.find(g => copy.memberships.some(m => m.group_id === g.id && m.user_id === DEMO_USER))?.id || '';
      });
      if (targetId === selectedId) {
        setSelectedId(nextId);
        if (nextId) localStorage.setItem('kollyan-group', nextId);
        else localStorage.removeItem('kollyan-group');
      }
      return;
    }
    if (name === 'record_payment_range') {
      if (!isAdmin) throw new Error('ADMIN_ONLY');
      let count = 0;
      mutateDemo(copy => {
        const g = copy.groups.find(g => g.id === args.p_group);
        if (!g) throw new Error('GROUP_UNAVAILABLE');
        const familyIds = (args.p_families as string[]) || [];
        const families = familyIds.map(id => {
          const f = copy.families.find(f => f.id === id && f.group_id === g.id);
          if (!f) throw new Error('FAMILY_INVALID');
          return f;
        });
        const planned = planPaymentRange(families, g, copy.payments, {
          startMonth: String(args.p_start_month),
          endMonth: String(args.p_end_month),
          amount: Number(args.p_amount),
          paidOn: String(args.p_paid_on),
          status: (args.p_status as Payment['status']) || 'paid',
        });
        for (const op of planned) {
          const existing = copy.payments.find(p => p.group_id === op.values.group_id && p.family_id === op.values.family_id && p.month === op.values.month);
          if (existing) Object.assign(existing, op.values);
          else copy.payments.push({ id: crypto.randomUUID(), ...op.values });
        }
        count = planned.length;
      });
      return count;
    }
    if (name === 'delete_family') {
      if (!isAdmin) throw new Error('ADMIN_ONLY');
      mutateDemo(copy => {
        const family = copy.families.find(f => f.id === args.p_family && f.group_id === group?.id);
        if (!family) throw new Error('ADMIN_ONLY');
        if (copy.memberships.some(m => m.family_id === family.id)) throw new Error('FAMILY_HAS_MEMBERS');
        copy.entries = copy.entries.filter(e => e.family_id !== family.id);
        copy.payments = copy.payments.filter(p => p.family_id !== family.id);
        copy.requests = copy.requests.filter(r => r.family_id !== family.id);
        copy.families = copy.families.filter(f => f.id !== family.id);
      }); return;
    }
    if (name === 'archive_family') { if (!isAdmin) throw new Error('ADMIN_ONLY'); mutateDemo(copy => { if (copy.memberships.some(m => m.family_id === args.p_family)) throw new Error('FAMILY_HAS_MEMBERS'); copy.families.find(f => f.id === args.p_family)!.archived_at = today(); }); return; }
    if (name === 'update_membership') { if (!isAdmin) throw new Error('ADMIN_ONLY'); mutateDemo(copy => { const m = copy.memberships.find(m => m.id === args.p_membership)!; const role = args.p_role as Membership['role']; if (role !== m.role) { if (m.role === 'host' || role === 'host') throw new Error('HOST_PROTECTED'); if (!isHost) throw new Error('HOST_ONLY'); } m.family_id = args.p_family as string | null; m.role = role; }); return; }
    if (name === 'remove_membership') { if (!isAdmin) throw new Error('ADMIN_ONLY'); mutateDemo(copy => { const m = copy.memberships.find(m => m.id === args.p_membership)!; if (m.user_id === DEMO_USER) throw new Error('SELF_REMOVAL_BLOCKED'); if (m.role === 'host') throw new Error('HOST_PROTECTED'); if (m.role === 'admin' && !isHost) throw new Error('HOST_ONLY'); copy.memberships = copy.memberships.filter(x => x.id !== m.id); }); return; }
    if (name === 'transfer_host') { if (!isHost) throw new Error('HOST_ONLY'); mutateDemo(copy => { const m = copy.memberships.find(m => m.id === args.p_membership)!; if (m.user_id === DEMO_USER) throw new Error('ALREADY_HOST'); copy.memberships.forEach(x => { if (x.group_id === m.group_id && x.role === 'host') x.role = 'admin'; }); m.role = 'host'; }); return; }
    if (name === 'create_invitation') { if (!isAdmin) throw new Error('ADMIN_ONLY'); if (!(INVITE_TIME_FRAMES as readonly number[]).includes(Number(args.p_minutes))) throw new Error('INVALID_EXPIRY'); const code = randomInviteCode(data.invitations.map(i => i.code)); mutateDemo(copy => { const now = new Date().toISOString(); copy.invitations.forEach(i => { if (i.group_id === args.p_group && !i.revoked_at && i.expires_at > now) i.revoked_at = now; }); copy.invitations.push({ id: crypto.randomUUID(), group_id: String(args.p_group), code, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + Number(args.p_minutes) * 60000).toISOString(), revoked_at: null, use_count: 0 }); }); return code; }
    if (name === 'mark_notifications_read') { mutateDemo(copy => copy.notifications.forEach(n => { if (n.user_id === DEMO_USER) n.is_read = true; })); return; }
    throw new Error('LIVE_ONLY');
  };
  const upload = async (file: File, kind: Asset['kind'], title: string) => {
    validateFile(file, kind); if (!group || !isAdmin) throw new Error('ADMIN_ONLY');
    if (demo) { if (file.size > 2 * 1024 * 1024) throw new Error('DEMO_FILE_SIZE'); const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); }); await save('assets', { group_id: group.id, kind, title, path: null, url }); return; }
    await uploadAsset(file, group.id, kind, title);
    refresh(); notifySaved();
  };
  const assetUrl = async (asset: Asset) => { if (demo && asset.url?.startsWith('data:')) return asset.url; if (asset.url && safeUrl(asset.url)) return asset.url; if (!live || !asset.path) throw new Error('NOT_CONNECTED'); return fileUrl(asset.id); };
  return <AppContext.Provider value={{ data, success: success.split(':').slice(1).join(':'), loading: (!demo && !authReady) || query.isLoading, error: authError || query.error?.message || null, demo, user, userId, language, setLanguage: v => { setLanguageState(v); localStorage.setItem('kollyan-language', v); document.documentElement.lang = v; }, t: (en, bn) => language === 'en' ? en : bn, selectedId, select: id => { setSelectedId(id); localStorage.setItem('kollyan-group', id); }, group, isAdmin, isHost, memberView, setMemberView, save, remove, rpc, upload, assetUrl, refresh, enterDemo: () => { sessionStorage.setItem('kollyan-demo', 'true'); setDemo(true); setMemberView(false); }, exitDemo: () => { sessionStorage.removeItem('kollyan-demo'); setDemo(false); setMemberView(false); } }}>{children}</AppContext.Provider>;
}
export const useStore = () => { const value = useContext(AppContext); if (!value) throw new Error('Missing StoreProvider'); return value; };
