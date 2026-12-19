import { neon } from '@neondatabase/serverless';
import { currentUser, finishGoogle, signOut, startGoogle } from './auth';
import { deleteFiles, downloadFile, filesToDelete, uploadFile } from './files';
import { listMembers } from './members';
import { appOrigin, databaseError, hasuraSession, json, type Env } from './env';

const OPERATIONS = new Set(['read', 'insert', 'update', 'delete', 'rpc']);
const MAX_BODY = 256 * 1024;

/** Browsers send Origin on POSTs; reject writes started by another site. */
const sameOrigin = (request: Request, env: Env) => {
  const origin = request.headers.get('origin');
  return !origin || origin === appOrigin(request, env);
};

async function fund(request: Request, env: Env) {
  if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  if (!sameOrigin(request, env)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'INVALID_BODY' }, 415);
  const session = await currentUser(request, env);
  if (!session) return json({ error: 'AUTH_REQUIRED' }, 401);
  const text = await request.text();
  if (text.length > MAX_BODY) return json({ error: 'INVALID_BODY' }, 413);
  let body: { operation?: unknown; payload?: unknown };
  try { body = JSON.parse(text); } catch { return json({ error: 'INVALID_BODY' }, 400); }
  if (typeof body.operation !== 'string' || !OPERATIONS.has(body.operation) || typeof body.payload !== 'object' || body.payload === null) return json({ error: 'INVALID_BODY' }, 400);
  const payload = body.payload as Record<string, unknown>;
  try {
    // Deleting an asset or a whole group also removes the stored files, once the database agrees.
    const doomed = await filesToDelete(env, body.operation, payload);
    const [row] = await neon(env.DATABASE_URL).query('select result from public.kollyan_api($1, $2::jsonb, $3::json)', [body.operation, JSON.stringify(payload), hasuraSession(session.user.id)]) as { result: unknown }[];
    if (doomed.length) await deleteFiles(env, doomed).catch(error => console.error('file cleanup', error));
    return json({ result: row?.result ?? null }, 200, session.renew ? { 'set-cookie': session.renew } : {});
  } catch (error) { return databaseError(error); }
}

async function files(request: Request, env: Env, pathname: string) {
  const session = await currentUser(request, env);
  if (!session) return json({ error: 'AUTH_REQUIRED' }, 401);
  if (pathname === '/api/files' && request.method === 'POST') {
    if (!sameOrigin(request, env)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
    try { return await uploadFile(request, env, session.user); } catch (error) { return databaseError(error); }
  }
  if (request.method === 'GET') return downloadFile(env, session.user, pathname.slice('/api/files/'.length));
  return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
}

async function members(request: Request, env: Env) {
  if (request.method !== 'GET') return json({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const found = await currentUser(request, env);
  if (!found) return json({ error: 'AUTH_REQUIRED' }, 401);
  return listMembers(request, env, found.user);
}

async function session(request: Request, env: Env) {
  const found = await currentUser(request, env);
  if (!found) return json({ user: null });
  const { id, email, display_name, avatar_url } = found.user;
  return json({ user: { id, email, displayName: display_name, avatarUrl: avatar_url } }, 200, found.renew ? { 'set-cookie': found.renew } : {});
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    try {
      if (pathname === '/api/fund') return await fund(request, env);
      if (pathname === '/api/files' || pathname.startsWith('/api/files/')) return await files(request, env, pathname);
      if (pathname === '/api/members') return await members(request, env);
      if (pathname === '/api/auth/session' && request.method === 'GET') return await session(request, env);
      if (pathname === '/api/auth/google' && request.method === 'GET') return await startGoogle(request, env);
      if (pathname === '/api/auth/callback/google' && request.method === 'GET') return await finishGoogle(request, env);
      if (pathname === '/api/auth/signout' && request.method === 'POST') {
        if (!sameOrigin(request, env)) return json({ error: 'FORBIDDEN_ORIGIN' }, 403);
        return await signOut(request, env);
      }
      if (pathname === '/api/health') return json({ ok: true });
      if (pathname.startsWith('/api/')) return json({ error: 'NOT_FOUND' }, 404);
      return env.ASSETS.fetch(request);
    } catch (error) {
      console.error('unhandled', error instanceof Error ? error.stack : error);
      return json({ error: 'SERVER_ERROR' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
