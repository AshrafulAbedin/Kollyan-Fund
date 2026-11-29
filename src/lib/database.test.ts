import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import migration from '../../supabase/migrations/202611070001_kollyan_fund.sql?raw';

// Execute the actual migration against PostgreSQL WASM. The only stubs are the
// provider-owned auth/storage schemas, roles and JWT helper functions.
const db = new PGlite();
const admin = '00000000-0000-4000-8000-000000000001';
const member = '00000000-0000-4000-8000-000000000002';
const outsider = '00000000-0000-4000-8000-000000000003';
const fourth = '00000000-0000-4000-8000-000000000004';
let group: string, family: string;
async function identity(id: string, anonymous = false) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: id, is_anonymous: anonymous })]);
  await db.exec('set role authenticated');
}
async function scalar<T>(sql: string, params: unknown[] = []) { const result = await db.query<Record<string, T>>(sql, params); return Object.values(result.rows[0])[0]; }
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select (current_setting('request.jwt.claims',true)::jsonb->>'sub')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb $$;
    grant usage on schema auth,storage to authenticated,anon;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select,insert,delete on storage.objects to authenticated;
    insert into auth.users(id) values('${admin}'),('${member}'),('${outsider}'),('${fourth}');`);
  await db.exec(migration);
  await identity(admin);
  group = await scalar<string>("select public.create_group('Test Family','Test','Residential',false,'2025-01-01')");
  family = await scalar<string>("insert into public.families(group_id,name,start_month) values($1,'Family A','2025-01-01') returning id", [group]);
}, 60000);
afterAll(async () => { await db.close(); });

describe('database authorization and finance integration', () => {
  it('creates the first admin, independent defaults, and negative base savings', async () => {
    expect(await scalar<string>('select role from public.memberships where group_id=$1', [group])).toBe('admin');
    expect(await scalar<string>('select contribution from public.groups where id=$1', [group])).toBe('1000.00');
    expect(await scalar<string>('select monthly_target from public.groups where id=$1', [group])).toBe('6000.00');
    await db.query('update public.groups set base_savings=-500 where id=$1', [group]);
    expect(await scalar<string>('select base_savings from public.groups where id=$1', [group])).toBe('-500.00');
  });
  it('enforces overdue-first, duplicate prevention, and protects history from deletion', async () => {
    const insert = "insert into public.payments(group_id,family_id,month,amount,paid_on,status) values($1,$2,$3,1000,'2025-02-10','paid')";
    await expect(db.query(insert, [group, family, '2025-02-01'])).rejects.toThrow('OVERDUE_FIRST');
    await db.query(insert, [group, family, '2025-01-01']);
    await db.query(insert, [group, family, '2025-02-01']);
    await expect(db.query(insert, [group, family, '2025-02-01'])).rejects.toThrow();
    await expect(db.query("update public.payments set status='pending' where family_id=$1 and month='2025-01-01'", [family])).rejects.toThrow('LATER_PAYMENT_EXISTS');
    await expect(db.query('delete from public.payments where family_id=$1', [family])).rejects.toThrow('permission denied');
  });
  it('denies anonymous access and outsider private-group reads', async () => {
    await db.exec('reset role; set role anon');
    await expect(db.query('select * from public.payments')).rejects.toThrow('permission denied');
    await expect(db.query("select public.discover_groups('','all')")).rejects.toThrow('permission denied');
    await identity(outsider);
    for (const table of ['groups','families','payments','entries','memberships','assets','invitations']) expect(await scalar<number>(`select count(*)::int from public.${table}`)).toBe(0);
    await identity(outsider, true);
    await expect(db.query("select public.create_group('Anon','','Other',false,'2025-01-01')")).rejects.toThrow('AUTH_REQUIRED');
  });
  it('supports public join approval and notifications without exposing fund data', async () => {
    await identity(admin); await db.query('update public.groups set is_public=true where id=$1', [group]);
    await identity(member);
    const visible = await db.query("select * from public.discover_groups('Test','Residential')");
    expect(Object.keys(visible.rows[0] as object).sort()).toEqual(['category','description','id','name']);
    expect(await scalar<number>('select count(*)::int from public.payments')).toBe(0);
    await db.query("select public.request_join($1,$2,'Member One')", [group, family]);
    const request = await scalar<string>('select id from public.join_requests');
    await identity(admin);
    expect(await scalar<number>("select count(*)::int from public.notifications where kind='join_request'")).toBe(1);
    await db.query('select public.review_join_request($1,true)', [request]);
    await identity(member);
    expect(await scalar<number>('select count(*)::int from public.payments')).toBe(2);
    expect(await scalar<number>("select count(*)::int from public.notifications where kind='approved'")).toBe(1);
    await db.exec('select public.mark_notifications_read()');
    expect(await scalar<number>('select count(*)::int from public.notifications where not is_read')).toBe(0);
    await expect(db.query("insert into public.entries(group_id,kind,purpose,amount,occurred_on) values($1,'expense','Unauthorized',1,'2025-01-01')", [group])).rejects.toThrow('row-level security');
    await expect(db.query("update public.memberships set role='admin' where user_id=$1", [member])).rejects.toThrow('permission denied');
    await expect(db.query("select public.request_join($1,$2,'Again')", [group, family])).rejects.toThrow('ALREADY_MEMBER');
  });
  it('rejects a join request and notifies only its requester', async () => {
    await identity(fourth);
    await db.query("select public.request_join($1,$2,'Another member')", [group, family]);
    const request = await scalar<string>("select id from public.join_requests where status='pending'");
    await identity(admin);
    await db.query('select public.review_join_request($1,false)', [request]);
    await identity(fourth);
    expect(await scalar<number>("select count(*)::int from public.notifications where kind='rejected'")).toBe(1);
    expect(await scalar<number>('select count(*)::int from public.memberships')).toBe(0);
  });
  it('allows admin expense changes and lets members see the updated record', async () => {
    await identity(admin);
    const entry = await scalar<string>("insert into public.entries(group_id,kind,purpose,amount,occurred_on) values($1,'expense','Support',100,'2025-01-02') returning id", [group]);
    await db.query('update public.entries set amount=200 where id=$1', [entry]);
    await identity(member);
    expect(await scalar<string>('select amount from public.entries where id=$1', [entry])).toBe('200.00');
    // RLS returns no updated rows for an unauthorized member.
    expect((await db.query('update public.entries set amount=999 where id=$1 returning id', [entry])).rows).toHaveLength(0);
    await identity(admin);
    await db.query('delete from public.entries where id=$1', [entry]);
    expect(await scalar<number>('select count(*)::int from public.entries where id=$1', [entry])).toBe(0);
  });
  it('keeps the last admin and validates safe family assignment', async () => {
    await identity(admin);
    const membership = await scalar<string>('select id from public.memberships where user_id=$1', [admin]);
    await expect(db.query("select public.update_membership($1,null,'member')", [membership])).rejects.toThrow('LAST_ADMIN');
    await expect(db.query('select public.remove_membership($1)', [membership])).rejects.toThrow('SELF_REMOVAL_BLOCKED');
    await expect(db.query('select public.archive_family($1)', [family])).rejects.toThrow('FAMILY_HAS_MEMBERS');
  });
  it('uses trusted invitation expiry, rejects revoked/expired/reused invitations', async () => {
    await identity(admin);
    await expect(db.query('select public.create_invitation($1,4)', [group])).rejects.toThrow('INVALID_EXPIRY');
    const expired = await scalar<string>('select public.create_invitation($1,5)', [group]);
    await db.exec('reset role');
    await db.query("update public.invitations set created_at=now()-interval '10 minutes',expires_at=now()-interval '5 minutes' where code=$1", [expired]);
    await identity(outsider);
    await expect(db.query('select public.accept_invitation($1)', [expired])).rejects.toThrow('INVITE_INVALID');
    await identity(admin);
    const revoked = await scalar<string>('select public.create_invitation($1,60)', [group]);
    await db.query('update public.invitations set revoked_at=now() where code=$1', [revoked]);
    await identity(outsider);
    await expect(db.query('select public.accept_invitation($1)', [revoked])).rejects.toThrow('INVITE_INVALID');
    await identity(admin);
    const valid = await scalar<string>('select public.create_invitation($1,60)', [group]);
    await identity(outsider);
    expect(await scalar<string>('select public.accept_invitation($1)', [valid])).toBe(group);
    await identity(fourth);
    await expect(db.query('select public.accept_invitation($1)', [valid])).rejects.toThrow('INVITE_INVALID');
  });
  it('protects private stored files and preserves archived family payments', async () => {
    await identity(admin);
    const path = `${group}/00000000-0000-4000-8000-000000000099.pdf`;
    await db.query("insert into storage.objects(bucket_id,name) values('group-files',$1)", [path]);
    await db.query("insert into public.assets(group_id,kind,title,path) values($1,'document','Rules',$2)", [group,path]);
    await identity(member);
    expect(await scalar<number>('select count(*)::int from storage.objects')).toBe(1);
    await identity(fourth);
    expect(await scalar<number>('select count(*)::int from storage.objects')).toBe(0);
    await expect(db.query("insert into storage.objects(bucket_id,name) values('group-files',$1)", [`${group}/00000000-0000-4000-8000-000000000098.pdf`])).rejects.toThrow('row-level security');
    await identity(admin);
    const memberId = await scalar<string>('select id from public.memberships where user_id=$1', [member]);
    await db.query('delete from public.assets where path=$1', [path]);
    // Admin cleanup must still work after the metadata link is removed.
    expect(await scalar<number>('select count(*)::int from storage.objects')).toBe(1);
    await db.query('delete from storage.objects where name=$1', [path]);
    expect(await scalar<number>('select count(*)::int from storage.objects')).toBe(0);
    await db.query("select public.update_membership($1,null,'member')", [memberId]);
    await db.query('select public.archive_family($1)', [family]);
    expect(await scalar<number>('select count(*)::int from public.payments where family_id=$1', [family])).toBe(2);
    expect(await scalar<boolean>('select archived_at is not null from public.families where id=$1', [family])).toBe(true);
  });
  it('enforces annual-report eligibility in the database', async () => {
    await identity(admin);
    await expect(db.query('select public.authorize_annual_report($1,2025)', [group])).rejects.toThrow('ANNUAL_LOCKED');
    const g = await scalar<string>("select public.create_group('Annual test','','Other',false,'2024-12-01')");
    const f = await scalar<string>("insert into public.families(group_id,name,start_month) values($1,'Late join','2024-12-01') returning id", [g]);
    await db.query("insert into public.payments(group_id,family_id,month,amount,paid_on,status) values($1,$2,'2024-12-01',1000,'2024-12-15','paid')", [g,f]);
    expect(await scalar<boolean>('select public.authorize_annual_report($1,2024)', [g])).toBe(true);
    await expect(db.query('select public.authorize_annual_report($1,2099)', [g])).rejects.toThrow('ANNUAL_LOCKED');
  });
});
