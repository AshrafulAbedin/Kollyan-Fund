import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import pg from 'pg';

// Adds the sign-in tables and links each existing user's Google account from the Nhost backup.
// Safe to re-run. Run: node --env-file=.env.local scripts/migrate-neon-auth.mjs
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
await c.query(await readFile(new URL('../neon/001_sessions.sql', import.meta.url), 'utf8'));
const dir = resolve('backup', (await readdir(resolve('backup'))).sort().at(-1));
const providers = JSON.parse(await readFile(join(dir, 'tables', 'auth.user_providers.json'), 'utf8'))
  .filter(p => p.provider_id === 'google').map(p => ({ provider: 'google', provider_user_id: p.provider_user_id, user_id: p.user_id }));
const { rowCount } = await c.query(`insert into auth.accounts(provider, provider_user_id, user_id)
  select provider, provider_user_id, user_id from jsonb_populate_recordset(null::auth.accounts, $1::jsonb) on conflict do nothing`, [JSON.stringify(providers)]);
const { rows: [{ count }] } = await c.query('select count(*)::int from auth.accounts');
console.log(`Linked ${rowCount} new Google accounts; ${count} in total for ${providers.length} in the backup.`);
await c.end();
