import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

// Run locally only. Never import this file into the browser bundle.
const host = 'https://vyfohmwwdwetbmtdudwv.hasura.ap-southeast-1.nhost.run';
const secret = process.env.NHOST_ADMIN_SECRET;
if (!secret) throw new Error('Set NHOST_ADMIN_SECRET locally, or use node --env-file=.env.nhost scripts/setup-nhost.mjs. Never paste the secret into chat.');
const apply = process.argv.includes('--apply');
async function request(path, body) {
  const response = await fetch(host + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hasura-admin-secret': secret }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error(`Nhost setup failed (${response.status}): ${result.internal?.error?.message || result.error || result.message || result.code || 'Inspect the Hasura console'}`);
  return result;
}
const exported = await request('/v1/metadata', { type: 'export_metadata', args: {} });
const metadata = exported.metadata || exported;
const source = metadata.sources?.find(s => s.name === 'default');
if (!source) throw new Error('Expected the default PostgreSQL source. No changes were made.');
const check = await request('/v2/query', { type: 'run_sql', args: { source: 'default', read_only: true, sql: "select tablename from pg_tables where schemaname='public' and tablename in ('groups','families','memberships','payments','entries','assets','join_requests','invitations','notifications','kollyan_api_result');" } });
if (check.result?.length > 1) throw new Error('Application tables already exist. This first-install script will not overwrite them. Review the existing schema before continuing.');
const files = await request('/v2/query', { type: 'run_sql', args: { source: 'default', read_only: true, sql: 'select count(*) from storage.files;' } });
if (Number(files.result?.[1]?.[0] || 0) > 0) throw new Error('Storage already contains files. This setup is only for the confirmed empty project.');
const operations = JSON.parse(await readFile(new URL('../nhost/metadata-operations.json', import.meta.url), 'utf8')).args;
const fileTable = source.tables.find(t => t.table.schema === 'storage' && t.table.name === 'files');
if (!fileTable) throw new Error('Nhost storage.files is not tracked. Check project provisioning first.');
const drops = [];
for (const kind of ['select','insert','update','delete']) {
  for (const permission of fileTable[`${kind}_permissions`] || []) {
    if (['user','public','anonymous'].includes(permission.role)) drops.push({ type: `pg_drop_${kind}_permission`, args: { source: 'default', table: fileTable.table, role: permission.role } });
  }
}
console.log(`Project verified. Plan: apply four SQL migrations; replace ${drops.length} default file permissions; apply ${operations.length} metadata operations. No billing settings are changed.`);
if (!apply) { console.log('Read-only preflight passed. Run again with --apply to perform this installation.'); process.exit(0); }
// Export may contain provider configuration, so keep it in an ignored local backup.
await writeFile(resolve('.nhost-metadata-backup.local.json'), JSON.stringify(metadata, null, 2));
const first = await readFile(new URL('../nhost/001_kollyan.sql', import.meta.url), 'utf8');
const second = await readFile(new URL('../nhost/002_api.sql', import.meta.url), 'utf8');
const third = await readFile(new URL('../nhost/003_family_expenses.sql', import.meta.url), 'utf8');
const fourth = await readFile(new URL('../nhost/004_delete_family.sql', import.meta.url), 'utf8');
const fifth = await readFile(new URL('../nhost/005_payment_range.sql', import.meta.url), 'utf8');
const sixth = await readFile(new URL('../nhost/006_delete_group.sql', import.meta.url), 'utf8');
const seventh = await readFile(new URL('../nhost/007_group_location.sql', import.meta.url), 'utf8');
const eighth = await readFile(new URL('../nhost/008_invite_codes.sql', import.meta.url), 'utf8');
// One SQL transaction: failure leaves no partially installed application schema.
const sql = first.replace(/commit;\s*$/i, '') + second.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + third.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + fourth.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + fifth.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + sixth.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + seventh.replace(/^begin;\s*/i, '').replace(/commit;\s*$/i, '') + eighth.replace(/^begin;\s*/i, '');
await request('/v2/query', { type: 'run_sql', args: { source: 'default', sql, cascade: false } });
try {
  await request('/v1/metadata', { type: 'bulk', args: [...drops, ...operations] });
} catch (error) {
  console.error('SQL installed, but metadata setup needs attention. Do not rerun the first-install script. Review nhost/metadata-operations.json and the local metadata backup; no application data was deleted.');
  throw error;
}
const consistency = await request('/v1/metadata', { type: 'get_inconsistent_metadata', args: {} });
if (!consistency.is_consistent) throw new Error('Metadata is inconsistent. Inspect the Hasura console before enabling sign-in.');
console.log('Database and permissions installed. Configure Google OAuth, then verify with separate admin and member accounts.');
