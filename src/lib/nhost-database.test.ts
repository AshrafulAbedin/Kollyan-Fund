import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import schema from '../../nhost/001_kollyan.sql?raw';
import api from '../../nhost/002_api.sql?raw';
import familyDeletion from '../../nhost/004_delete_family.sql?raw';
import paymentRange from '../../nhost/005_payment_range.sql?raw';
import groupDeletion from '../../nhost/006_delete_group.sql?raw';
import groupLocation from '../../nhost/007_group_location.sql?raw';
import inviteCodes from '../../nhost/008_invite_codes.sql?raw';
import familyExpenses from '../../nhost/003_family_expenses.sql?raw';
import hostRole from '../../nhost/009_host_role.sql?raw';
import optionalAmounts from '../../nhost/010_optional_amounts.sql?raw';
import metadata from '../../nhost/metadata-operations.json';

const db = new PGlite();
const admin = '00000000-0000-4000-8000-000000000001';
const member = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const fifth = '00000000-0000-4000-8000-000000000005';
const sixth = '00000000-0000-4000-8000-000000000006';
let group: string, family: string;
async function call<T = unknown>(user: string, operation: string, payload: object, role = 'user'): Promise<T> {
  const { rows } = await db.query<{ result: T }>('select * from public.kollyan_api($1,$2::jsonb,$3::json)', [operation, JSON.stringify(payload), JSON.stringify({ 'x-hasura-role': role, 'x-hasura-user-id': user })]);
  return rows[0].result;
}
const rpc = <T = unknown>(user: string, name: string, args: object = {}) => call<T>(user, 'rpc', { name, args });
beforeAll(async () => {
  await db.exec(`create schema auth; create table auth.users(id uuid primary key);
    create schema storage;
    create table storage.buckets(id text primary key,max_upload_file_size bigint,min_upload_file_size bigint,download_expiration int,presigned_urls_enabled boolean);
    create table storage.files(id uuid primary key,bucket_id text,mime_type text,size bigint);
    insert into auth.users values('${admin}'),('${member}'),('${outsider}'),('${fifth}'),('${sixth}');`);
  await db.exec(schema); await db.exec(api); await db.exec(familyExpenses); await db.exec(familyDeletion); await db.exec(paymentRange); await db.exec(groupDeletion); await db.exec(groupLocation); await db.exec(inviteCodes);
  group = await rpc<string>(admin, 'create_group', { p_name: 'Nhost family', p_description: '', p_category: 'Residential', p_public: true, p_start: '2025-01-01' });
  const created = await call<{ id: string }>(admin, 'insert', { table: 'families', values: { group_id: group, name: 'Family A', start_month: '2025-01-01' } });
  family = created.id;
}, 60000);
afterAll(() => db.close());

describe('Nhost gateway authorization and finance', () => {
  it('uses a non-owner, non-bypass role and rejects anonymous sessions', async () => {
    const { rows } = await db.query('select rolname,rolsuper,rolbypassrls from pg_roles where rolname=$1', ['kollyan_member']);
    expect(rows[0]).toMatchObject({ rolsuper: false, rolbypassrls: false });
    await expect(call('', 'read', { table: 'groups' }, 'public')).rejects.toThrow('AUTH_REQUIRED');
    expect(await call(outsider, 'read', { table: 'groups' })).toEqual([]);
  });
  it('denies table injection, role escalation and protected-column edits', async () => {
    await expect(call(admin, 'read', { table: 'auth.users' })).rejects.toThrow('UNKNOWN_TABLE');
    await expect(call(admin, 'update', { table: 'memberships', id: admin, values: { role: 'admin' } })).rejects.toThrow('permission denied');
    await expect(call(admin, 'update', { table: 'groups', id: group, values: { tracking_start: '2020-01-01' } })).rejects.toThrow('permission denied');
    await expect(call(admin, 'insert', { table: 'families', values: { 'name);drop table groups;--': 'x' } })).rejects.toThrow('INVALID_COLUMN');
  });
  it('enforces ordering, duplicates and payment history protections through the actual gateway', async () => {
    const values = { group_id: group, family_id: family, month: '2025-02-01', amount: 1000, paid_on: '2025-02-10', status: 'paid' };
    await expect(call(admin, 'insert', { table: 'payments', values })).rejects.toThrow('OVERDUE_FIRST');
    values.month = '2025-01-01';
    const payment = await call<{ id: string }>(admin, 'insert', { table: 'payments', values });
    await expect(call(admin, 'insert', { table: 'payments', values })).rejects.toThrow('duplicate');
    await expect(call(admin, 'delete', { table: 'payments', id: payment.id })).rejects.toThrow('permission denied');
    const count = await rpc<number>(admin, 'record_payment_range', { p_group: group, p_families: [family], p_start_month: '2025-02-01', p_end_month: '2025-04-01', p_amount: 1000, p_paid_on: '2025-02-15', p_status: 'paid' });
    expect(count).toBe(3);
  });
  it('joins by approval and permits member reads while denying financial edits', async () => {
    await rpc(member, 'request_join', { p_group: group, p_family: family, p_name: 'Member' });
    const requests = await call<{ id: string }[]>(admin, 'read', { table: 'join_requests' });
    await rpc(admin, 'review_join_request', { p_request: requests[0].id, p_approve: true });
    expect(await call(member, 'read', { table: 'payments' })).toHaveLength(4);
    await expect(call(member, 'update', { table: 'groups', id: group, values: { base_savings: 999 } })).rejects.toThrow('WRITE_NOT_ALLOWED');
    expect(await call(outsider, 'read', { table: 'payments' })).toEqual([]);
  });
  it('persists family expenses, supports reassignment and rejects cross-group links', async () => {
    const values = { group_id: group, family_id: family, kind: 'expense', purpose: 'Family support', amount: 125, occurred_on: '2025-01-10', notes: '' };
    const expense = await call<{ id: string }>(admin, 'insert', { table: 'entries', values });
    await call(admin, 'update', { table: 'entries', id: expense.id, values: { amount: 250, family_id: null } });
    let rows = await call<{ id: string; amount: number; family_id: string | null }[]>(admin, 'read', { table: 'entries' });
    expect(rows.find(e => e.id === expense.id)).toMatchObject({ amount: 250, family_id: null });
    await call(admin, 'update', { table: 'entries', id: expense.id, values: { family_id: family } });
    rows = await call(admin, 'read', { table: 'entries' });
    expect(rows.find(e => e.id === expense.id)?.family_id).toBe(family);
    await expect(call(member, 'update', { table: 'entries', id: expense.id, values: { amount: 900 } })).rejects.toThrow('WRITE_NOT_ALLOWED');
    const otherGroup = await rpc<string>(admin, 'create_group', { p_name: 'Other fund', p_description: '', p_category: 'Residential', p_public: false, p_start: '2025-01-01' });
    await expect(call(admin, 'insert', { table: 'entries', values: { ...values, group_id: otherGroup } })).rejects.toThrow('entries_family_group_fk');
    await expect(call(admin, 'insert', { table: 'entries', values: { ...values, kind: 'addition' } })).rejects.toThrow('entries_expense_family_check');
  });
  it('deletes only the selected family and its transactions, with admin authorization', async () => {
    const f = await call<{ id: string }>(admin, 'insert', { table: 'families', values: { group_id: group, name: 'Delete me', start_month: '2025-01-01' } });
    await call(admin, 'insert', { table: 'payments', values: { group_id: group, family_id: f.id, month: '2025-01-01', amount: 1000, paid_on: '2025-01-10', status: 'paid' } });
    await call(admin, 'insert', { table: 'entries', values: { group_id: group, family_id: f.id, kind: 'expense', purpose: 'Support', amount: 200, occurred_on: '2025-01-10', notes: '' } });
    await expect(rpc(member, 'delete_family', { p_family: f.id })).rejects.toThrow('ADMIN_ONLY');
    await expect(rpc(outsider, 'delete_family', { p_family: f.id })).rejects.toThrow('ADMIN_ONLY');
    const memberships = await call<{ id: string; user_id: string }[]>(admin, 'read', { table: 'memberships', field: 'group_id', value: group });
    const owner = memberships.find(m => m.user_id === admin)!;
    await rpc(admin, 'update_membership', { p_membership: owner.id, p_family: f.id, p_role: 'admin' });
    await expect(rpc(admin, 'delete_family', { p_family: f.id })).rejects.toThrow('FAMILY_HAS_MEMBERS');
    await rpc(admin, 'update_membership', { p_membership: owner.id, p_family: null, p_role: 'admin' });
    await rpc(admin, 'delete_family', { p_family: f.id });
    expect((await call<{ id: string }[]>(admin, 'read', { table: 'families' })).some(row => row.id === f.id)).toBe(false);
    expect((await call<{ id: string }[]>(admin, 'read', { table: 'families' })).some(row => row.id === family)).toBe(true);
    for (const table of ['payments', 'entries']) expect((await call<{ family_id: string }[]>(admin, 'read', { table })).some(row => row.family_id === f.id)).toBe(false);
  });
  it('preserves last-admin and self-removal protections', async () => {
    const members = await call<{ id: string; role: string }[]>(admin, 'read', { table: 'memberships' });
    const owner = members.find(m => m.role === 'admin')!;
    await expect(rpc(admin, 'update_membership', { p_membership: owner.id, p_family: null, p_role: 'member' })).rejects.toThrow('LAST_ADMIN');
    await expect(rpc(admin, 'remove_membership', { p_membership: owner.id })).rejects.toThrow('SELF_REMOVAL_BLOCKED');
  });
  it('creates unique, time-limited invite codes that several people can use', async () => {
    await expect(rpc(admin, 'create_invitation', { p_group: group, p_minutes: 5 })).rejects.toThrow('INVALID_EXPIRY');
    await expect(rpc(admin, 'create_invitation', { p_group: group, p_minutes: 20160 })).rejects.toThrow('INVALID_EXPIRY');
    await expect(rpc(outsider, 'create_invitation', { p_group: group, p_minutes: 60 })).rejects.toThrow('ADMIN_ONLY');
    const codes: string[] = [];
    for (const m of [60, 1440, 10080]) codes.push(await rpc<string>(admin, 'create_invitation', { p_group: group, p_minutes: m }));
    for (const c of codes) { expect(c).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/); expect(c).toMatch(/[0-9]/); expect(c).toMatch(/[A-Z]/); }
    expect(new Set(codes).size).toBe(codes.length);
    // Only one code is active per group: each new code retired the previous one.
    const active = (await call<{ code: string; revoked_at: string | null; expires_at: string }[]>(admin, 'read', { table: 'invitations', field: 'group_id', value: group }))
      .filter(i => !i.revoked_at && new Date(i.expires_at) > new Date());
    expect(active.map(i => i.code)).toEqual([codes[2]]);
    await expect(rpc(sixth, 'accept_invitation', { p_code: codes[0] })).rejects.toThrow('INVITE_INVALID');
    const code = codes[2];
    // Pasted with a dash, spaces and lower case still works.
    const pasted = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `;
    expect(await rpc(outsider, 'accept_invitation', { p_code: pasted })).toBe(group);
    await expect(rpc(outsider, 'accept_invitation', { p_code: code })).rejects.toThrow('ALREADY_MEMBER');
    expect(await rpc(fifth, 'accept_invitation', { p_code: code })).toBe(group);
    const [row] = (await call<{ id: string; code: string; use_count: number }[]>(admin, 'read', { table: 'invitations', field: 'group_id', value: group })).filter(i => i.code === code);
    expect(row.use_count).toBe(2);
    await call(admin, 'update', { table: 'invitations', id: row.id, values: { revoked_at: new Date().toISOString() } });
    await expect(rpc(sixth, 'accept_invitation', { p_code: code })).rejects.toThrow('INVITE_INVALID');
    const expiring = await rpc<string>(admin, 'create_invitation', { p_group: group, p_minutes: 60 });
    await db.query("update public.invitations set created_at=now()-interval '2 hours',expires_at=now()-interval '1 hour' where code=$1", [expiring]);
    await expect(rpc(sixth, 'accept_invitation', { p_code: expiring })).rejects.toThrow('INVITE_INVALID');
    await expect(rpc(sixth, 'accept_invitation', { p_code: 'NOTAREALCODE' })).rejects.toThrow('INVITE_INVALID');
    await expect(rpc(admin, 'pg_read_file', {})).rejects.toThrow('UNKNOWN_OPERATION');
  });
  it('never issues the same invite code twice, even after its group is deleted', async () => {
    const temp = await rpc<string>(admin, 'create_group', { p_name: 'Code registry', p_description: '', p_category: 'Club', p_public: false, p_start: '2025-01-01' });
    const code = await rpc<string>(admin, 'create_invitation', { p_group: temp, p_minutes: 60 });
    await rpc(admin, 'delete_group', { p_group: temp });
    expect((await db.query('select 1 from private.issued_invite_codes where code=$1', [code])).rows).toHaveLength(1);
    await expect(db.query('insert into private.issued_invite_codes(code) values($1)', [code])).rejects.toThrow('duplicate');
    const { rows } = await db.query<{ code: string }>('select private.new_invite_code() as code from generate_series(1,500)');
    const many = rows.map(r => r.code);
    expect(new Set(many).size).toBe(500);
    for (const c of many) { expect(c).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/); expect(c).toMatch(/[0-9]/); expect(c).toMatch(/[A-Z]/); }
  });
  it('reserves uploads under the group and rejects invalid blob metadata', async () => {
    const id = '00000000-0000-4000-8000-000000000011';
    const asset = await call<{ file_id: string }>(admin, 'insert', { table: 'assets', values: { group_id: group, kind: 'gallery', title: 'Photo', path: `${group}/${id}.png`, url: null } });
    expect(asset.file_id).toBe(id);
    await expect(db.query('insert into storage.files values($1,$2,$3,$4)', [id, 'group-files', 'text/html', 100])).rejects.toThrow('FILE_TYPE_OR_SIZE');
    await expect(db.query('insert into storage.files values($1,$2,$3,$4)', [id, 'group-files', 'application/pdf', 100])).rejects.toThrow('FILE_TYPE');
    await db.query('insert into storage.files values($1,$2,$3,$4)', [id, 'group-files', 'image/png', 100]);
  });
  it('ships injected session configuration and no public storage permissions', () => {
    const tracked = metadata.args.find(op => op.type === 'pg_track_function');
    expect(tracked?.args.configuration).toMatchObject({ session_argument: 'hasura_session', exposed_as: 'mutation' });
    expect(metadata.args.filter(op => op.type.includes('permission')).every(op => op.args.role === 'user')).toBe(true);
    const storage = metadata.args.filter(op => op.type.includes('permission') && op.args.table?.schema === 'storage');
    expect(storage).toHaveLength(3);
    for (const operation of storage) expect(JSON.stringify(operation)).toContain('kollyan_members');
  });
  it('deletes a group and all its data with admin-only authorization while leaving other groups intact', async () => {
    const disposable = await rpc<string>(admin, 'create_group', { p_name: 'Disposable fund', p_description: '', p_category: 'Residential', p_public: true, p_start: '2025-01-01' });
    const df = await call<{ id: string }>(admin, 'insert', { table: 'families', values: { group_id: disposable, name: 'Temp family', start_month: '2025-01-01' } });
    await call(admin, 'insert', { table: 'payments', values: { group_id: disposable, family_id: df.id, month: '2025-01-01', amount: 1000, paid_on: '2025-01-10', status: 'paid' } });
    await call(admin, 'insert', { table: 'entries', values: { group_id: disposable, family_id: df.id, kind: 'expense', purpose: 'Temp expense', amount: 150, occurred_on: '2025-01-12', notes: '' } });
    await rpc(admin, 'create_invitation', { p_group: disposable, p_minutes: 60 });
    await rpc(member, 'request_join', { p_group: disposable, p_family: df.id, p_name: 'Member' });
    await expect(rpc(member, 'delete_group', { p_group: disposable })).rejects.toThrow('ADMIN_ONLY');
    await expect(rpc(outsider, 'delete_group', { p_group: disposable })).rejects.toThrow('ADMIN_ONLY');
    await rpc(admin, 'delete_group', { p_group: disposable });
    expect((await call<{ id: string }[]>(admin, 'read', { table: 'groups' })).some(g => g.id === disposable)).toBe(false);
    expect((await call<{ id: string }[]>(admin, 'read', { table: 'groups' })).some(g => g.id === group)).toBe(true);
    for (const table of ['families', 'payments', 'entries', 'invitations', 'join_requests', 'memberships', 'assets', 'notifications']) {
      expect(await call<unknown[]>(admin, 'read', { table, field: 'group_id', value: disposable })).toEqual([]);
    }
  });
});

describe('optional contribution and target (009 and 010)', () => {
  beforeAll(async () => { await db.exec(hostRole); await db.exec(optionalAmounts); });
  it('creates a group without amounts, then lets its host set and clear each one', async () => {
    const id = await rpc<string>(admin, 'create_group', { p_name: 'Flexible fund', p_description: '', p_category: 'Other', p_public: false, p_start: '2025-01-01' });
    const read = async () => (await call<{ id: string; contribution: number | null; monthly_target: number | null }[]>(admin, 'read', { table: 'groups' })).find(g => g.id === id);
    expect(await read()).toMatchObject({ contribution: null, monthly_target: null });
    await call(admin, 'update', { table: 'groups', id, values: { contribution: 250.5 } });
    expect(await read()).toMatchObject({ contribution: 250.5, monthly_target: null });
    await call(admin, 'update', { table: 'groups', id, values: { contribution: null, monthly_target: 9000 } });
    expect(await read()).toMatchObject({ contribution: null, monthly_target: 9000 });
    await expect(call(admin, 'update', { table: 'groups', id, values: { contribution: 0 } })).rejects.toThrow('violates');
    await expect(call(outsider, 'update', { table: 'groups', id, values: { monthly_target: 1 } })).rejects.toThrow('WRITE_NOT_ALLOWED');
  });
  it('still rejects zero or negative amounts, and keeps existing groups as they were', async () => {
    const args = { p_name: 'Bad amounts', p_description: '', p_category: 'Other', p_public: false, p_start: '2025-01-01' };
    await expect(rpc(admin, 'create_group', { ...args, p_contribution: -5 })).rejects.toThrow('CONTRIBUTION_INVALID');
    await expect(rpc(admin, 'create_group', { ...args, p_target: 0 })).rejects.toThrow('TARGET_INVALID');
    const groups = await call<{ id: string; contribution: number; monthly_target: number }[]>(admin, 'read', { table: 'groups' });
    expect(groups.find(g => g.id === group)).toMatchObject({ contribution: 1000, monthly_target: 6000 });
  });
});
