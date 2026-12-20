import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import auth from '../../neon/000_auth.sql?raw';
import { noticeText } from './notices';
import type { Notice } from './domain';

// Every migration in order, so the triggers are tested against the same schema as the live database.
const migrations = import.meta.glob<string>('../../nhost/*.sql', { query: '?raw', import: 'default', eager: true });
const db = new PGlite();
const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [host, admin, member, relative, joiner] = [1, 2, 3, 4, 5].map(uuid);
let group: string, familyA: string, familyB: string;
async function call<T = unknown>(user: string, operation: string, payload: object): Promise<T> {
  const { rows } = await db.query<{ result: T }>('select * from public.kollyan_api($1,$2::jsonb,$3::json)', [operation, JSON.stringify(payload), JSON.stringify({ 'x-hasura-role': 'user', 'x-hasura-user-id': user })]);
  return rows[0].result;
}
const rpc = <T = unknown>(user: string, name: string, args: object = {}) => call<T>(user, 'rpc', { name, args });
const inbox = (user: string) => call<Notice[]>(user, 'read', { table: 'notifications', field: 'user_id', value: user });
const kinds = async (user: string) => (await inbox(user)).map(n => n.kind).sort();
const membership = async (user: string) => (await db.query<{ id: string }>('select id from public.memberships where group_id=$1 and user_id=$2', [group, user])).rows[0].id;
const assign = async (by: string, user: string, family: string | null, role = 'member') => rpc(by, 'update_membership', { p_membership: await membership(user), p_family: family, p_role: role });
const join = async (user: string) => rpc(user, 'accept_invitation', { p_code: await rpc(host, 'create_invitation', { p_group: group, p_minutes: 60 }) });
const pay = (months: [string, string], amount: number, status = 'paid', families = [familyA]) => rpc(host, 'record_payment_range', { p_group: group, p_families: families, p_start_month: months[0], p_end_month: months[1], p_amount: amount, p_paid_on: '2026-03-10', p_status: status });
const addFamily = async (name: string) => (await call<{ id: string }>(host, 'insert', { table: 'families', values: { group_id: group, name, start_month: '2026-01-01' } })).id;
const clear = () => db.exec('delete from public.notifications');

beforeAll(async () => {
  await db.exec(auth);
  await db.exec(`create schema storage;
    create table storage.buckets(id text primary key,max_upload_file_size bigint,min_upload_file_size bigint,download_expiration int,presigned_urls_enabled boolean);
    create table storage.files(id uuid primary key,bucket_id text,mime_type text,size bigint);`);
  for (const name of Object.keys(migrations).sort()) await db.exec(migrations[name]);
  for (const [user, name] of [[host, 'Host'], [admin, 'Admin'], [member, 'Member'], [relative, 'Relative'], [joiner, '']]) await db.query('insert into auth.users(id,email,display_name) values($1,$2,$3)', [user, `${name.toLowerCase() || 'noname'}@example.com`, name]);
}, 60000);
afterAll(() => db.close());
// A new group with two families; member and relative belong to family A.
beforeEach(async () => {
  group = await rpc<string>(host, 'create_group', { p_name: 'Our fund', p_description: '', p_category: 'Residential', p_public: true, p_start: '2026-01-01' });
  familyA = await addFamily('Family A'); familyB = await addFamily('Family B');
  await join(admin); await assign(host, admin, null, 'admin');
  for (const user of [member, relative]) { await join(user); await assign(host, user, familyA); }
  await clear();
});

describe('membership notifications', () => {
  it('tells the host and admins, not ordinary members, when someone joins with an invite code', async () => {
    await join(joiner);
    for (const user of [host, admin]) expect(await inbox(user)).toMatchObject([{ kind: 'member_joined', is_read: false, data: { person: 'noname', group: 'Our fund' } }]);
    for (const user of [member, joiner]) expect(await inbox(user)).toEqual([]);
  });
  it('tells a member when they are given a family, moved or taken out, and not on a save that changes nothing', async () => {
    await join(joiner); await clear();
    await assign(host, joiner, familyA);
    expect(await inbox(joiner)).toMatchObject([{ kind: 'family_assigned', data: { family: 'Family A', group: 'Our fund' } }]);
    await assign(host, joiner, familyA);
    expect(await inbox(joiner)).toHaveLength(1);
    await clear(); await assign(admin, joiner, familyB);
    expect(await inbox(joiner)).toMatchObject([{ kind: 'family_assigned', data: { family: 'Family B' } }]);
    await clear(); await assign(host, joiner, null);
    expect(await inbox(joiner)).toMatchObject([{ kind: 'family_unassigned', data: { family: 'Family B' } }]);
    for (const user of [host, admin, member]) expect(await inbox(user)).toEqual([]);
  });
  it('does not notify people about their own action', async () => {
    await assign(host, host, familyA, 'host');
    await pay(['2026-01-01', '2026-01-01'], 500);
    expect(await inbox(host)).toEqual([]);
    expect(await kinds(member)).toEqual(['payment_paid']);
  });
  it('names who is asking to join, and tells them the answer and the other admins that they joined', async () => {
    await rpc(joiner, 'request_join', { p_group: group, p_family: familyB, p_name: ' New Person ' });
    for (const user of [host, admin]) expect(await inbox(user)).toMatchObject([{ kind: 'join_request', data: { person: 'New Person', family: 'Family B' } }]);
    const [request] = await call<{ id: string }[]>(host, 'read', { table: 'join_requests', field: 'group_id', value: group });
    await rpc(host, 'review_join_request', { p_request: request.id, p_approve: true });
    expect(await inbox(joiner)).toMatchObject([{ kind: 'approved', data: { family: 'Family B', group: 'Our fund' } }]);
    expect(await kinds(admin)).toEqual(['join_request', 'member_joined']);
    expect(await kinds(host)).toEqual(['join_request']);
  });
  it('reports role changes, handing over the host role, and removal', async () => {
    await assign(host, member, familyA, 'admin');
    expect(await inbox(member)).toMatchObject([{ kind: 'role_changed', data: { role: 'admin' } }]);
    await rpc(host, 'remove_membership', { p_membership: await membership(relative) });
    expect(await inbox(relative)).toMatchObject([{ kind: 'member_removed', data: { group: 'Our fund' } }]);
    await clear(); await rpc(host, 'transfer_host', { p_membership: await membership(member) });
    expect(await inbox(member)).toMatchObject([{ kind: 'role_changed', data: { role: 'host' } }]);
    expect(await inbox(host)).toEqual([]);
  });
});

describe('money notifications', () => {
  it('tells every member of that family, and nobody else, when a contribution is recorded', async () => {
    await call(admin, 'insert', { table: 'payments', values: { group_id: group, family_id: familyA, month: '2026-01-01', amount: 750, paid_on: '2026-01-10', status: 'paid' } });
    for (const user of [member, relative]) expect(await inbox(user)).toMatchObject([{ kind: 'payment_paid', data: { amount: 750, family: 'Family A', month: '2026-01-01' } }]);
    for (const user of [host, admin]) expect(await inbox(user)).toEqual([]);
    await clear(); await pay(['2026-01-01', '2026-01-01'], 900, 'paid', [familyB]);
    expect(await inbox(member)).toEqual([]);
  });
  it('sums several months saved together into one notification per family', async () => {
    await assign(host, relative, familyB); await clear();
    await pay(['2026-01-01', '2026-03-01'], 500, 'paid', [familyA, familyB]);
    for (const [user, family] of [[member, 'Family A'], [relative, 'Family B']]) expect(await inbox(user)).toMatchObject([{ kind: 'payment_paid', data: { amount: 1500, month: '2026-01-01', last_month: '2026-03-01', family } }]);
  });
  it('reports a changed amount and a payment set back to pending, but not an identical save', async () => {
    await pay(['2026-01-01', '2026-01-01'], 500); await clear();
    await pay(['2026-01-01', '2026-01-01'], 500);
    expect(await inbox(member)).toEqual([]);
    await pay(['2026-01-01', '2026-01-01'], 800);
    expect(await inbox(member)).toMatchObject([{ kind: 'payment_updated', data: { amount: 800 } }]);
    await clear(); await pay(['2026-01-01', '2026-01-01'], 800, 'pending');
    expect(await kinds(member)).toEqual(['payment_pending']);
  });
  it('reports expenses added, changed, moved and deleted for a family, but not whole-fund expenses', async () => {
    const values = { group_id: group, kind: 'expense', purpose: 'Medicine', amount: 300, occurred_on: '2026-01-10', notes: '' };
    await call(host, 'insert', { table: 'entries', values });
    expect(await inbox(member)).toEqual([]);
    const { id } = await call<{ id: string }>(host, 'insert', { table: 'entries', values: { ...values, family_id: familyA } });
    expect(await inbox(member)).toMatchObject([{ kind: 'expense_added', data: { purpose: 'Medicine', amount: 300, family: 'Family A' } }]);
    await clear(); await call(host, 'update', { table: 'entries', id, values: { notes: 'Receipt kept' } });
    expect(await inbox(member)).toEqual([]);
    await call(host, 'update', { table: 'entries', id, values: { amount: 350 } });
    expect(await inbox(member)).toMatchObject([{ kind: 'expense_updated', data: { amount: 350 } }]);
    await assign(host, relative, familyB); await clear();
    await call(host, 'update', { table: 'entries', id, values: { family_id: familyB } });
    expect(await kinds(member)).toEqual(['expense_removed']);
    expect(await kinds(relative)).toEqual(['expense_added']);
    await clear(); await call(host, 'delete', { table: 'entries', id });
    expect(await kinds(relative)).toEqual(['expense_removed']);
  });
});

describe('notification safety', () => {
  it('keeps them private, marks only your own as read, and refuses forged ones', async () => {
    await pay(['2026-01-01', '2026-01-01'], 500);
    expect(await call(relative, 'read', { table: 'notifications', field: 'user_id', value: member })).toEqual([]);
    await rpc(member, 'mark_notifications_read');
    expect((await inbox(member))[0].is_read).toBe(true);
    expect((await inbox(relative))[0].is_read).toBe(false);
    await expect(call(member, 'insert', { table: 'notifications', values: { user_id: host, group_id: group, kind: 'approved' } })).rejects.toThrow('permission denied');
    const { rows } = await db.query<{ allowed: boolean }>("select has_function_privilege('kollyan_member', p.oid, 'execute') as allowed from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname like 'notify%'");
    expect(rows).toEqual(Array(6).fill({ allowed: false }));
  });
  it('still deletes a group whose families have members, payments and expenses', async () => {
    await pay(['2026-01-01', '2026-01-01'], 500);
    await call(host, 'insert', { table: 'entries', values: { group_id: group, family_id: familyA, kind: 'expense', purpose: 'Medicine', amount: 300, occurred_on: '2026-01-10', notes: '' } });
    await rpc(host, 'delete_group', { p_group: group });
    expect((await db.query('select 1 from public.notifications where group_id=$1', [group])).rows).toEqual([]);
    expect((await db.query('select 1 from public.groups where id=$1', [group])).rows).toEqual([]);
  });
});

describe('notification text', () => {
  const notice = (kind: string, data?: Notice['data']): Notice => ({ id: '1', user_id: member, group_id: 'g', kind, is_read: false, created_at: '2026-01-01', data });
  it('has its own words in both languages for every kind the database allows', async () => {
    const { rows: [{ def }] } = await db.query<{ def: string }>("select pg_get_constraintdef(oid) as def from pg_constraint where conname='notifications_kind_check'");
    const allowed = [...def.matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
    expect(allowed).toHaveLength(14);
    for (const language of ['en', 'bn'] as const) {
      const titles = allowed.map(kind => noticeText(notice(kind, { family: 'Family A' }), language).title);
      expect(new Set([...titles, noticeText(notice('something_new'), language).title]).size).toBe(15);
    }
  });
  it('shows the amount, months, family and group, and copes with older notifications without data', () => {
    expect(noticeText(notice('payment_paid', { amount: 1500, month: '2026-01-01', last_month: '2026-03-01', family: 'Family A', group: 'Our fund' }), 'en').detail).toBe('৳1,500 · Jan 2026 – Mar 2026 · Family A · Our fund');
    expect(noticeText(notice('expense_added', { purpose: 'Medicine', amount: 300, family: 'Family A' }), 'en').detail).toBe('Medicine · ৳300 · Family A');
    expect(noticeText(notice('join_request'), 'en')).toEqual({ title: 'New group join request', detail: '' });
  });
});
