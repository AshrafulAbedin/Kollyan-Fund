import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';

// End-to-end checks against a running Worker (default http://127.0.0.1:8787), using temporary
// sessions for a group's host (or an admin) and for someone in no group, instead of real Google sign-ins.
// Only those two sessions are written, and they are deleted afterwards.
// Run: node --env-file=.env.local scripts/test-worker.mjs [baseUrl]
const base = process.argv[2] || 'http://127.0.0.1:8787';
const db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
const sha256 = text => createHash('sha256').update(text).digest('hex');
const token = randomBytes(32).toString('base64url');
// The group with the most payments, so the payment checks have something to find.
const { rows: [admin] } = await db.query(`select user_id, group_id, role from public.memberships m where role in ('host', 'admin')
  order by role = 'host' desc, (select count(*) from public.payments p where p.group_id = m.group_id) desc, id limit 1`);
const { rows: [outsider] } = await db.query(`select id from auth.users where id not in (select user_id from public.memberships) limit 1`);
if (!admin || !outsider) {
  await db.end();
  throw new Error(`This test needs ${admin ? 'a user who belongs to no group' : 'a group with a host or admin'}. Nothing was changed.`);
}
// What the API should return, read straight from the database.
const { rows: ownGroups } = await db.query('select group_id from public.memberships where user_id = $1 order by group_id', [admin.user_id]);
const { rows: [{ count }] } = await db.query('select count(*)::int from public.payments where group_id = $1', [admin.group_id]);
const paymentCount = Math.min(count, 500); // The API returns at most 500 rows per request.
const outsiderToken = randomBytes(32).toString('base64url');
const hashes = [sha256(token), sha256(outsiderToken)];
await db.query(`insert into auth.sessions(token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 hour'), ($3, $4, now() + interval '1 hour')`,
  [hashes[0], admin.user_id, hashes[1], outsider.id]);

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };
const call = (path, { cookie, method = 'GET', body, headers = {} } = {}) => fetch(base + path, {
  method, redirect: 'manual', body: body && JSON.stringify(body),
  headers: { ...(cookie ? { cookie: `kf_session=${cookie}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
});
const fund = (cookie, operation, payload, headers) => call('/api/fund', { cookie, method: 'POST', body: { operation, payload }, headers });

try {
  check('health', (await call('/api/health')).ok);
  check('no session -> user null', (await (await call('/api/auth/session')).json()).user === null);
  check('fund without session -> 401', (await fund(null, 'read', { table: 'groups' })).status === 401);
  check('bad cookie -> 401', (await fund('nonsense', 'read', { table: 'groups' })).status === 401);

  const start = await call('/api/auth/google?redirect=/dashboard');
  const location = start.headers.get('location') || '';
  check('google start redirects to Google with PKCE', start.status === 302 && location.startsWith('https://accounts.google.com/') && location.includes('code_challenge_method=S256'));
  check('oauth cookie is HttpOnly + SameSite', /kf_oauth=.*HttpOnly; SameSite=Lax/.test(start.headers.get('set-cookie') || ''));
  const evil = await call('/api/auth/google?redirect=//evil.example');
  check('open redirect blocked', JSON.parse(decodeURIComponent(/kf_oauth=([^;]+)/.exec(evil.headers.get('set-cookie'))[1])).redirect === '/');
  check('callback with wrong state is refused', (await call('/api/auth/callback/google?code=x&state=y')).headers.get('location')?.includes('auth_error'));

  const me = await (await call('/api/auth/session', { cookie: token })).json();
  check(`session returns the ${admin.role}`, me.user?.id === admin.user_id);
  const groups = await fund(token, 'read', { table: 'groups' });
  const groupsBody = await groups.json();
  const groupIds = groupsBody.result?.map(g => g.id).sort().join();
  check(`${admin.role} reads exactly their own groups`, groups.ok && groupIds === ownGroups.map(g => g.group_id).sort().join(), `got ${groupsBody.result?.length} of ${ownGroups.length}`);
  const payments = await (await fund(token, 'read', { table: 'payments', field: 'group_id', value: admin.group_id })).json();
  check(`${admin.role} reads the group's payments`, payments.result?.length === paymentCount, `got ${payments.result?.length} of ${paymentCount}`);
  const outsiderRead = await (await fund(outsiderToken, 'read', { table: 'payments', field: 'group_id', value: admin.group_id })).json();
  check('outsider sees no payments', outsiderRead.result?.length === 0, `got ${outsiderRead.result?.length} of ${paymentCount}`);
  const outsiderWrite = await fund(outsiderToken, 'update', { table: 'groups', id: admin.group_id, values: { name: 'hijacked' } });
  check('outsider cannot rename group', outsiderWrite.status === 400, `${outsiderWrite.status} ${(await outsiderWrite.json()).error}`);
  const badTable = await fund(token, 'read', { table: 'auth.sessions' });
  check('unknown table refused', badTable.status === 400 && (await badTable.json()).error === 'UNKNOWN_TABLE');
  check('cross-site POST refused', (await fund(token, 'read', { table: 'groups' }, { origin: 'https://evil.example' })).status === 403);
  check('non-JSON POST refused', (await fetch(base + '/api/fund', { method: 'POST', headers: { cookie: `kf_session=${token}`, 'content-type': 'text/plain' }, body: '{}' })).status === 415);

  const out = await call('/api/auth/signout', { cookie: token, method: 'POST' });
  check('sign out clears cookie', out.ok && /kf_session=;.*Max-Age=0/.test(out.headers.get('set-cookie') || ''));
  check('signed-out token no longer works', (await fund(token, 'read', { table: 'groups' })).status === 401);
} finally {
  await db.query('delete from auth.sessions where token_hash = any($1)', [hashes]);
  await db.end();
}
console.log(failed ? `${failed} FAILED` : 'All checks passed');
process.exitCode = failed ? 1 : 0;
