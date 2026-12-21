import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { initializeAuth, fundRequest, uploadAsset, fileUrl, SIGNED_OUT_EVENT } from './api';
import type { AppUser as User } from './api';
import { rememberAccount } from './accounts';
import { emptyData, safeUrl, validateFile } from './domain';
import type { Asset, FundData, Group, Language } from './domain';
const tableMap = { groups: 'groups', memberships: 'memberships', families: 'families', payments: 'payments', entries: 'entries', assets: 'assets', requests: 'join_requests', invitations: 'invitations', notifications: 'notifications' } as const;
type Table = keyof typeof tableMap;
type Values = Record<string, unknown>;
type Context = {
  data: FundData; loading: boolean; error: string | null; user: User | null; userId: string; success: string;
  language: Language; setLanguage: (value: Language) => void; t: (en: string, bn: string) => string;
  selectedId: string; select: (id: string) => void; group?: Group; isAdmin: boolean; isHost: boolean;
  save: (table: Table, values: Values, id?: string) => Promise<void>; remove: (table: Table, id: string) => Promise<void>;
  rpc: (name: string, args: Values) => Promise<unknown>; upload: (file: File, kind: Asset['kind'], title: string) => Promise<void>;
  assetUrl: (asset: Asset) => Promise<string>; refresh: () => void;
};
const AppContext = createContext<Context | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null); const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const activeIdentity = useRef<string | null>(null);
  const [language, setLanguageState] = useState<Language>(localStorage.getItem('kollyan-language') === 'bn' ? 'bn' : 'en');
  const [selectedId, setSelectedId] = useState(localStorage.getItem('kollyan-group') || '');
  const [success, setSuccess] = useState('');
  const notifySaved = () => setSuccess(`${Date.now()}:${language === 'en' ? 'Changes saved successfully.' : 'পরিবর্তন সফলভাবে সংরক্ষিত হয়েছে।'}`);
  useEffect(() => { if (!success) return; const timeout = setTimeout(() => setSuccess(''), 3500); return () => clearTimeout(timeout); }, [success]);
  useEffect(() => {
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
      }
    };
    // The server ended the session (expired or signed out elsewhere): back to sign-in.
    const signedOut = () => update(null);
    window.addEventListener(SIGNED_OUT_EVENT, signedOut);
    void initializeAuth().then(update).catch(error => { if (alive) setAuthError(error.message); })
      .finally(() => { if (alive) setAuthReady(true); });
    return () => { alive = false; window.removeEventListener(SIGNED_OUT_EVENT, signedOut); };
  }, [queryClient]);
  const userId = user?.id || '';
  const query = useQuery({ queryKey: ['fund', userId, selectedId], enabled: authReady && !!user, refetchInterval: 60_000, refetchIntervalInBackground: false, queryFn: async (): Promise<FundData> => {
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
  // The host keeps every admin permission.
  const isHost = myRole === 'host';
  const isAdmin = myRole === 'admin' || myRole === 'host';
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['fund'] }); };

  const save = async (table: Table, values: Values, id?: string) => {
    const changes = { ...values };
    if (id) { delete changes.group_id; if (table !== 'entries') delete changes.family_id; delete changes.month; delete changes.archived_at; }
    await fundRequest(id ? 'update' : 'insert', { table: tableMap[table], values: changes, id });
    await queryClient.invalidateQueries({ queryKey: ['fund'] }); notifySaved();
  };
  const remove = async (table: Table, id: string) => {
    // The Worker removes a deleted asset's stored file itself.
    await fundRequest('delete', { table: tableMap[table], id });
    refresh(); notifySaved();
  };
  const rpc = async (name: string, args: Values) => {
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
  };
  const upload = async (file: File, kind: Asset['kind'], title: string) => {
    validateFile(file, kind); if (!group || !isAdmin) throw new Error('ADMIN_ONLY');
    await uploadAsset(file, group.id, kind, title);
    refresh(); notifySaved();
  };
  const assetUrl = async (asset: Asset) => { if (asset.url && safeUrl(asset.url)) return asset.url; if (!asset.path) throw new Error('FILE_MISSING'); return fileUrl(asset.id); };
  return <AppContext.Provider value={{ data, success: success.split(':').slice(1).join(':'), loading: !authReady || query.isLoading, error: authError || query.error?.message || null, user, userId, language, setLanguage: v => { setLanguageState(v); localStorage.setItem('kollyan-language', v); document.documentElement.lang = v; }, t: (en, bn) => language === 'en' ? en : bn, selectedId, select: id => { setSelectedId(id); localStorage.setItem('kollyan-group', id); }, group, isAdmin, isHost, save, remove, rpc, upload, assetUrl, refresh }}>{children}</AppContext.Provider>;
}
export const useStore = () => { const value = useContext(AppContext); if (!value) throw new Error('Missing StoreProvider'); return value; };
