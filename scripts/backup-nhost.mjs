import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Read-only full backup of the Nhost project: every app table, the users, and every stored file.
// Run locally only: node --env-file=.env.nhost scripts/backup-nhost.mjs
const base = 'vyfohmwwdwetbmtdudwv';
const region = 'ap-southeast-1';
const hasura = `https://${base}.hasura.${region}.nhost.run`;
const storage = `https://${base}.storage.${region}.nhost.run/v1`;
const secret = process.env.NHOST_ADMIN_SECRET;
if (!secret) throw new Error('Set NHOST_ADMIN_SECRET, e.g. node --env-file=.env.nhost scripts/backup-nhost.mjs');
const headers = { 'content-type': 'application/json', 'x-hasura-admin-secret': secret };

async function sql(query) {
  const response = await fetch(hasura + '/v2/query', { method: 'POST', headers, body: JSON.stringify({ type: 'run_sql', args: { source: 'default', read_only: true, sql: query } }), signal: AbortSignal.timeout(120000) });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error(`Query failed (${response.status}): ${result.internal?.error?.message || result.error || result.code}`);
  return result.result.slice(1);
}

// Auth tables that hold live tokens or transient state are skipped on purpose.
const AUTH_KEEP = ['users', 'user_providers', 'user_roles', 'providers', 'roles'];
const tables = (await sql(`select table_schema, table_name from information_schema.tables
  where table_type = 'BASE TABLE' and (table_schema in ('public','private')
    or (table_schema = 'auth' and table_name in (${AUTH_KEEP.map(t => `'${t}'`).join(',')}))
    or (table_schema = 'storage' and table_name in ('files','buckets')))
  order by 1, 2`)).map(([schema, name]) => ({ schema, name }));

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dir = resolve('backup', stamp);
await mkdir(join(dir, 'tables'), { recursive: true });
await mkdir(join(dir, 'files'), { recursive: true });

const counts = {};
for (const { schema, name } of tables) {
  const [[json]] = await sql(`select coalesce(json_agg(t), '[]') from "${schema}"."${name}" t`);
  const rows = JSON.parse(json);
  counts[`${schema}.${name}`] = rows.length;
  await writeFile(join(dir, 'tables', `${schema}.${name}.json`), JSON.stringify(rows, null, 2));
}

// Column definitions of the live schema, in case it drifted from nhost/*.sql.
const [[columns]] = await sql(`select json_agg(c order by table_schema, table_name, ordinal_position) from (
  select table_schema, table_name, column_name, data_type, is_nullable, column_default, ordinal_position
  from information_schema.columns where table_schema in ('public','private')) c`);
await writeFile(join(dir, 'schema-columns.json'), columns || '[]');
const [[functions]] = await sql(`select coalesce(json_agg(json_build_object('schema', n.nspname, 'name', p.proname, 'definition', pg_get_functiondef(p.oid))), '[]')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.prokind = 'f'`);
await writeFile(join(dir, 'schema-functions.json'), functions);

const files = (await sql(`select coalesce(json_agg(f), '[]') from storage.files f`)).flat().map(JSON.parse)[0];
let downloaded = 0, failed = [];
for (const file of files) {
  const response = await fetch(`${storage}/files/${file.id}`, { headers: { 'x-hasura-admin-secret': secret }, signal: AbortSignal.timeout(120000) });
  if (!response.ok) { failed.push({ id: file.id, name: file.name, status: response.status }); continue; }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (file.size != null && bytes.length !== Number(file.size)) { failed.push({ id: file.id, name: file.name, status: 'size mismatch' }); continue; }
  await writeFile(join(dir, 'files', file.id), bytes);
  downloaded++;
}

const summary = { created: new Date().toISOString(), project: base, counts, files: { listed: files.length, downloaded, failed } };
await writeFile(join(dir, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(`Backup written to ${dir}`);
console.table(counts);
console.log(`Files: ${downloaded}/${files.length} downloaded${failed.length ? `, ${failed.length} FAILED (see summary.json)` : ''}`);
if (failed.length) process.exitCode = 1;
