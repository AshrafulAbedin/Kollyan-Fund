import { readFile } from 'node:fs/promises';
import pg from 'pg';

// Creates the Kollyan Fund schema on an EMPTY Neon database from the same SQL used on Nhost.
// Run locally only: node --env-file=.env.local scripts/setup-neon.mjs
const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL in .env.local (Neon connection string). Never paste it into chat.');
const client = new pg.Client({ connectionString: url });
await client.connect();

const { rows: [{ count }] } = await client.query(`select count(*)::int from information_schema.tables where table_schema in ('public','private','auth')`);
if (count > 0) throw new Error(`Database already has ${count} app tables. This script only runs on an empty database; nothing was changed.`);

const read = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
// Nhost-only statements: role switching, its storage service and its Hasura roles.
const adapt = sql => sql
  .replace(/^\s*set local role postgres;\s*$/gm, '')
  .replace(/insert into storage\.buckets[\s\S]*?;\s*\n/, '')
  .replace(/create trigger kollyan_file_validation before insert or update on storage\.files[^;]*;/, '')
  // ALTER ... OWNER needs the current role to be a member of the new owner on Neon.
  .replace(/alter function public\.kollyan_api\(text,jsonb,json\) owner to kollyan_member;/, 'grant kollyan_member to current_user; $&');

const steps = ['neon/000_auth.sql', ...['001_kollyan', '002_api', '003_family_expenses', '004_delete_family', '005_payment_range', '006_delete_group', '007_group_location', '008_invite_codes', '009_host_role', '010_optional_amounts', '011_notifications'].map(n => `nhost/${n}.sql`), 'neon/001_sessions.sql'];
for (const step of steps) {
  try { await client.query(adapt(await read(step))); console.log(`applied ${step}`); }
  catch (error) { await client.query('rollback').catch(() => {}); await client.end(); throw new Error(`${step} failed: ${error.message}`); }
}
await client.end();
console.log('Schema ready. Start the app and sign in, or load an Nhost backup first: node --env-file=.env.local scripts/import-backup.mjs');
