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
const status = await sql("select to_regprocedure('public.delete_family(uuid)')::text");
if (status.result?.[1]?.[0]?.includes('delete_family(uuid)')) { console.log('Family deletion function already installed.'); process.exit(0); }
const migration = await readFile(new URL('../nhost/004_delete_family.sql', import.meta.url), 'utf8');
console.log('Installs admin-only family deletion and updates the API. No family data is deleted by this migration.');
if (!process.argv.includes('--apply')) { console.log('Preflight passed; use --apply to install.'); process.exit(0); }
await sql(migration, false);
console.log('Family deletion migration installed.');
