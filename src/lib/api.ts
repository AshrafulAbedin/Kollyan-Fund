// The app's only connection to its backend: the Cloudflare Worker under /api (Neon Postgres + Workers KV).
// The session is an HttpOnly cookie the Worker sets after Google sign-in, so no token ever reaches this code.

/** False only in tests and demo-only builds (VITE_DEMO_ONLY=true): the app then runs as the local demo. */
export const live = import.meta.env.VITE_DEMO_ONLY !== 'true';
export type AppUser = { id: string; email?: string; displayName?: string; avatarUrl?: string };

/** Fired when the server says the session has ended, so the app can return to sign-in. */
export const SIGNED_OUT_EVENT = 'kollyan-signed-out';

// Google only accepts the redirect address registered for local development, and the session cookie
// belongs to one host name, so local work always happens on this exact origin.
const LOCAL_AUTH_ORIGIN = 'http://127.0.0.1:5173';
const isLocalLoopback = () =>
  typeof window !== 'undefined' &&
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
  !/jsdom/i.test(navigator.userAgent);

const AUTH_ERRORS: Record<string, string> = {
  cancelled: 'Google sign-in was not completed. Please try again.',
  state: 'Sign-in expired. Please start Google sign-in again in this browser.',
  expired: 'Sign-in expired. Please start Google sign-in again in this browser.',
  exchange: 'Google sign-in was not completed. Please try again.',
  token: 'Google sign-in was not completed. Please try again.',
  email: 'AUTH_EMAIL_UNVERIFIED',
  disabled: 'AUTH_DISABLED',
  setup: 'AUTH_NOT_CONFIGURED',
};

/** Leaves for Google's account picker; the Worker brings the person back signed in. */
export async function signInGoogle(email?: string) {
  if (!live) throw new Error('NOT_CONNECTED');
  const origin = isLocalLoopback() ? LOCAL_AUTH_ORIGIN : location.origin;
  const target = new URL('/api/auth/google', origin);
  if (email) target.searchParams.set('login_hint', email);
  const back = location.pathname + location.search;
  if (back !== '/') target.searchParams.set('redirect', back);
  location.assign(target.toString());
}

/** Who is signed in, or null. Also reports a failed Google sign-in that just redirected back here. */
export async function initializeAuth(): Promise<AppUser | null> {
  if (isLocalLoopback() && location.origin !== LOCAL_AUTH_ORIGIN) {
    const target = new URL(location.href);
    target.protocol = 'http:'; target.hostname = '127.0.0.1'; target.port = '5173';
    location.replace(target.toString());
    return new Promise(() => {}); // The page is leaving.
  }
  if (!live) return null;
  const url = new URL(location.href);
  const failure = url.searchParams.get('auth_error');
  if (failure) {
    url.searchParams.delete('auth_error');
    history.replaceState(null, '', url);
    throw new Error(AUTH_ERRORS[failure] || AUTH_ERRORS.cancelled);
  }
  const response = await fetch('/api/auth/session', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(await errorCode(response));
  const { user } = await response.json() as { user: AppUser | null };
  if (user) sessionStorage.removeItem('kollyan-demo');
  return user;
}

export async function signOut() {
  if (!live) return;
  try { await fetch('/api/auth/signout', { method: 'POST', credentials: 'same-origin' }); }
  finally { location.assign('/'); }
}

async function errorCode(response: Response) {
  try {
    const body = await response.json() as { error?: string };
    if (body.error) return body.error;
  } catch { /* Not JSON: a proxy or network page. */ }
  return response.status >= 500 ? 'SERVER_ERROR' : `Request failed (${response.status})`;
}

async function check(response: Response) {
  if (response.ok) return;
  const code = await errorCode(response);
  if (response.status === 401) window.dispatchEvent(new Event(SIGNED_OUT_EVENT));
  throw new Error(code);
}

/** One call to the database gateway (kollyan_api): read, insert, update, delete or rpc. */
export async function fundRequest<T = unknown>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!live) throw new Error('NOT_CONNECTED');
  const response = await fetch('/api/fund', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ operation, payload }),
  });
  await check(response);
  return (await response.json() as { result: T }).result;
}

export type MemberIdentity = { id: string; name: string; email: string | null };

/** Names and emails of a group's members and of people asking to join; admins and the host only. */
export async function fetchMembers(groupId: string): Promise<MemberIdentity[]> {
  if (!live) throw new Error('NOT_CONNECTED');
  const response = await fetch(`/api/members?${new URLSearchParams({ group: groupId })}`, { credentials: 'same-origin', headers: { accept: 'application/json' } });
  await check(response);
  return (await response.json() as { members: MemberIdentity[] }).members;
}

/** Stores the file and creates its asset row in one request; admins only. */
export async function uploadAsset(file: File, groupId: string, kind: 'document' | 'gallery', title: string) {
  if (!live) throw new Error('NOT_CONNECTED');
  const query = new URLSearchParams({ group: groupId, kind, title, name: file.name });
  const response = await fetch(`/api/files?${query}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': file.type }, body: file });
  await check(response);
}

/** Same-origin address of a stored file; the session cookie authorizes it. */
export const fileUrl = (assetId: string) => `/api/files/${encodeURIComponent(assetId)}`;
