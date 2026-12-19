import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { createHash } from 'node:crypto';
import auth from '../neon/000_auth.sql?raw';
import sessions from '../neon/001_sessions.sql?raw';
import schema from '../nhost/001_kollyan.sql?raw';
import api from '../nhost/002_api.sql?raw';
import hostRole from '../nhost/009_host_role.sql?raw';

// The real Worker and SQL, with an in-memory Postgres in place of Neon.
const db = new PGlite();
vi.mock('@neondatabase/serverless', () => ({ neon: () => ({ query: async (text: string, params: unknown[]) => (await db.query(text, params)).rows }) }));
import worker from './index';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const [host, admin, member, asking, outsider, group, otherGroup, family] = [1, 2, 3, 4, 5, 6, 7, 8].map(id);
const env = { DATABASE_URL: 'test' } as never;
const get = (user: string | null, groupId: string) => worker.fetch(new Request(`https://fund.test/api/members?group=${encodeURIComponent(groupId)}`, { headers: user ? { cookie: `kf_session=${user}` } : {} }), env);

beforeAll(async () => {
  await db.exec(auth); await db.exec(sessions);
  await db.exec(`create schema storage;
    create table storage.buckets(id text primary key,max_upload_file_size bigint,min_upload_file_size bigint,download_expiration int,presigned_urls_enabled boolean);
    create table storage.files(id uuid primary key,bucket_id text,mime_type text,size bigint);`);
  await db.exec(schema); await db.exec(api);
  for (const [user, name] of [[host, 'Host'], [admin, 'Admin'], [member, 'Member'], [asking, 'Asking'], [outsider, 'Outsider']]) {
    await db.query('insert into auth.users(id, email, display_name) values ($1, $2, $3)', [user, `${name.toLowerCase()}@example.com`, name]);
    await db.query(`insert into auth.sessions(token_hash, user_id, expires_at) values ($1, $2, now() + interval '80 days')`, [createHash('sha256').update(user).digest('hex'), user]);
  }
  await db.exec(hostRole);
  for (const g of [group, otherGroup]) await db.query(`insert into public.groups(id, name, description, category, is_public, contribution, monthly_target, base_savings, tracking_start) values ($1, 'Fund', '', 'Residential', true, 1000, 1000, 0, '2026-01-01')`, [g]);
  await db.query(`insert into public.families(id, group_id, name, start_month) values ($1, $2, 'Family', '2026-01-01')`, [family, group]);
  for (const [g, user, role] of [[group, host, 'host'], [group, admin, 'admin'], [group, member, 'member'], [otherGroup, outsider, 'host']]) await db.query('insert into public.memberships(group_id, user_id, role) values ($1, $2, $3)', [g, user, role]);
  await db.query(`insert into public.join_requests(group_id, user_id, family_id, display_name) values ($1, $2, $3, 'Typed name')`, [group, asking, family]);
}, 60000);
afterAll(() => db.close());

it('gives the host and admins the name and email of members and of people asking to join', async () => {
  for (const user of [host, admin]) {
    const response = await get(user, group);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ members: [
      { id: host, name: 'Host', email: 'host@example.com' }, { id: admin, name: 'Admin', email: 'admin@example.com' },
      { id: member, name: 'Member', email: 'member@example.com' }, { id: asking, name: 'Asking', email: 'asking@example.com' },
    ] });
  }
});

it('keeps emails from ordinary members, other groups’ hosts, people asking to join and signed-out visitors', async () => {
  for (const user of [member, outsider, asking]) {
    const response = await get(user, group);
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain('@');
  }
  expect((await get(null, group)).status).toBe(401);
  expect((await get(host, 'not-an-id')).status).toBe(400);
});

it('drops someone whose request was turned down', async () => {
  await db.query(`update public.join_requests set status = 'rejected' where user_id = $1`, [asking]);
  const { members } = await (await get(host, group)).json() as { members: { id: string }[] };
  expect(members.map(m => m.id)).toEqual([host, admin, member]);
});
