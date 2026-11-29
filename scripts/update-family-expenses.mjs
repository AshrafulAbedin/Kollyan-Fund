import { readFile } from 'node:fs/promises';
const secret = process.env.NHOST_ADMIN_SECRET;
if (!secret) throw new Error('NHOST_ADMIN_SECRET is required.');
const host = 'https://vyfohmwwdwetbmtdudwv.hasura.ap-southeast-1.nhost.run';
async function sql(query, readOnly = true) {
  const response = await fetch(host + '/v2/query', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hasura-admin-secret': secret }, body: JSON.stringify({ type: 'run_sql', args: { source: 'default', sql: query, read_only: readOnly, cascade: false } }), signal: AbortSignal.timeout(30000) });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error(`Migration failed: ${result.internal?.error?.message || result.error || response.status}`);
  return result;
}
const status = await sql("select column_name from information_schema.columns where table_schema='public' and table_name='entries' and column_name='family_id'");
if (status.result.length > 1) { console.log('Family expense column already installed.'); process.exit(0); }
const migration = await readFile(new URL('../nhost/003_family_expenses.sql', import.meta.url), 'utf8');
console.log('Migration adds an optional family link, a same-group foreign key, an expense-only check, an index and column permissions. Existing entries are preserved.');
if (!process.argv.includes('--apply')) { console.log('Preflight passed; use --apply to install.'); process.exit(0); }
await sql(migration, false);
console.log('Family expense migration installed.');
