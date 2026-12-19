// Compares Neon's functions and columns with the live Nhost schema saved in the latest backup.
// Run: node --env-file=.env.local scripts/verify-schema.mjs
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
const root = process.cwd();
const dir = root + '/backup/' + readdirSync(root + '/backup').sort().at(-1);
const live = JSON.parse(readFileSync(dir + '/schema-functions.json', 'utf8'));
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const { rows } = await c.query(`select n.nspname as schema, p.proname as name, pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prokind='f'`);
const norm = s => s.replace(/\s+/g, ' ').trim();
const key = f => `${f.schema}.${f.name}`;
const neon = new Map(rows.map(f => [key(f) + norm(f.definition).match(/\(([^)]*)\)/)[1], f]));
let same = 0;
for (const f of live) { const k = key(f) + norm(f.definition).match(/\(([^)]*)\)/)[1]; const n = neon.get(k); if (!n) console.log('MISSING on Neon:', key(f)); else if (norm(n.definition) !== norm(f.definition)) console.log('DIFFERENT:', key(f)); else same++; neon.delete(k); }
for (const k of neon.keys()) console.log('EXTRA on Neon:', k);
console.log(`${same}/${live.length} functions identical`);
const cols = JSON.parse(readFileSync(dir + '/schema-columns.json', 'utf8'));
const { rows: nc } = await c.query(`select table_schema, table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema in ('public','private')`);
const ns = new Set(nc.map(r => [r.table_schema, r.table_name, r.column_name, r.data_type, r.is_nullable].join('.')));
const diff = cols.filter(r => !ns.has([r.table_schema, r.table_name, r.column_name, r.data_type, r.is_nullable].join('.')));
console.log(diff.length ? diff : `all ${cols.length} live columns present with same type`, `(Neon has ${nc.length})`);
await c.end();
