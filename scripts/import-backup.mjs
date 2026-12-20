import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';

// Loads a backup made by backup-nhost.mjs into Neon in one transaction, then checks every row count.
// Run locally only: node --env-file=.env.local scripts/import-backup.mjs [backup/<folder>]
const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL in .env.local. Never paste it into chat.');
const dir = process.argv[2] ? resolve(process.argv[2]) : resolve('backup', (await readdir(resolve('backup'))).sort().at(-1));
const load = async table => JSON.parse(await readFile(join(dir, 'tables', `${table}.json`), 'utf8'));
const summary = JSON.parse(await readFile(join(dir, 'summary.json'), 'utf8'));

// Parents before children, so foreign keys hold.
const ORDER = ['groups', 'families', 'memberships', 'payments', 'entries', 'assets', 'join_requests', 'invitations', 'notifications', 'social_profiles', 'feed_posts'].map(t => `public.${t}`).concat('private.issued_invite_codes');

const client = new pg.Client({ connectionString: url });
await client.connect();
const { rows: [{ n }] } = await client.query('select (select count(*) from auth.users) + (select count(*) from public.groups) as n');
if (Number(n) > 0) throw new Error('Neon already has users or groups. Import only runs once, into a fresh schema; nothing was changed.');

async function insert(table, rows) {
  if (!rows.length) return 0;
  // Generated columns (assets.file_id) are recomputed by Postgres and cannot be inserted.
  const { rows: cols } = await client.query(`select column_name from information_schema.columns where table_schema=$1 and table_name=$2 and is_generated='NEVER'`, table.split('.'));
  const keep = cols.map(c => c.column_name).filter(c => c in rows[0]);
  const list = keep.map(c => `"${c}"`).join(',');
  const result = await client.query(`insert into ${table} (${list}) select ${list} from jsonb_populate_recordset(null::${table}, $1::jsonb)`, [JSON.stringify(rows)]);
  return result.rowCount;
}

try {
  await client.query('begin');
  // Historical payments were already validated when recorded; ordering checks would reject a bulk load.
  await client.query('alter table public.payments disable trigger user');
  await client.query('alter table public.feed_posts disable trigger user');
  // Nobody should be notified about restored history.
  await client.query('alter table public.memberships disable trigger user');
  await client.query('alter table public.entries disable trigger user');
  const users = (await load('auth.users')).map(u => ({ id: u.id, email: u.email, email_verified: u.email_verified, display_name: u.display_name || '', avatar_url: u.avatar_url || '', disabled: u.disabled, created_at: u.created_at, updated_at: u.updated_at }));
  const imported = { 'auth.users': await insert('auth.users', users) };
  for (const table of ORDER) imported[table] = await insert(table, await load(table));
  // Backups from before 009_host_role.sql have no host: one admin per group becomes host, as that migration does.
  await client.query(`update public.memberships set role = 'host'
    where id in (select distinct on (group_id) id from public.memberships
      where role = 'admin' and group_id not in (select group_id from public.memberships where role = 'host')
      order by group_id, id)`);
  await client.query('alter table public.payments enable trigger user');
  await client.query('alter table public.feed_posts enable trigger user');
  await client.query('alter table public.memberships enable trigger user');
  await client.query('alter table public.entries enable trigger user');

  const mismatches = [];
  for (const table of Object.keys(imported)) {
    const { rows: [{ count }] } = await client.query(`select count(*)::int from ${table}`);
    if (count !== summary.counts[table]) mismatches.push(`${table}: backup ${summary.counts[table]}, Neon ${count}`);
  }
  if (mismatches.length) throw new Error('Row counts differ, rolled back:\n' + mismatches.join('\n'));
  await client.query('commit');
  console.table(Object.fromEntries(Object.keys(imported).map(t => [t, summary.counts[t]])));
  console.log('Import committed. Every row count matches the backup.');
} catch (error) {
  await client.query('rollback');
  throw error;
} finally { await client.end(); }
