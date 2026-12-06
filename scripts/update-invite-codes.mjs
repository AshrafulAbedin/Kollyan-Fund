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
const status = await sql("select to_regclass('private.issued_invite_codes')::text");
if (status.result?.[1]?.[0] === 'private.issued_invite_codes') { console.log('Invite codes already installed.'); process.exit(0); }
const migration = await readFile(new URL('../nhost/008_invite_codes.sql', import.meta.url), 'utf8');
console.log('Installs shareable, time-limited invite codes (1 hour, 24 hours, 7 days). Existing invitations are kept; no group data is deleted.');
if (!process.argv.includes('--apply')) { console.log('Preflight passed; use --apply to install.'); process.exit(0); }
await sql(migration, false);
console.log('Invite code migration installed.');
