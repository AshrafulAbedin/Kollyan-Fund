import pg from 'pg';
// Read-only check that kollyan_api enforces access on Neon. Run: node --env-file=.env.local scripts/smoke-neon.mjs
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const session = id => JSON.stringify({ 'x-hasura-role': 'user', 'x-hasura-user-id': id });
const api = async (id, op, payload) => (await c.query('select result from public.kollyan_api($1,$2,$3)', [op, payload, session(id)])).rows[0].result;
await c.query('begin read only');
const { rows: [m] } = await c.query('select user_id, group_id, role from public.memberships limit 1');
const { rows: [outsider] } = await c.query('select id from auth.users where id not in (select user_id from public.memberships) limit 1');
const groups = await api(m.user_id, 'read', { table: 'groups' });
const payments = await api(m.user_id, 'read', { table: 'payments', field: 'group_id', value: m.group_id });
const entries = await api(m.user_id, 'read', { table: 'entries', field: 'group_id', value: m.group_id });
const g = groups[0];
const paid = payments.filter(p => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0);
const net = entries.reduce((s, e) => s + (e.kind === 'addition' ? 1 : -1) * Number(e.amount), 0);
console.log(`member (${m.role}): sees ${groups.length} group, ${payments.length} payments; balance = ${Number(g.base_savings) + paid + net}`);
console.log(`outsider: sees ${(await api(outsider.id, 'read', { table: 'groups' })).length} groups, ${(await api(outsider.id, 'read', { table: 'payments', field: 'group_id', value: m.group_id })).length} payments`);
console.log('unknown user: sees', (await api('00000000-0000-0000-0000-000000000000', 'read', { table: 'groups' })).length, 'groups');
try { await c.query(`select public.kollyan_api('read','{"table":"groups"}','{}')`); console.log('no session: allowed?!'); } catch (e) { console.log('no session:', e.message); }
await c.query('rollback'); await c.end();
