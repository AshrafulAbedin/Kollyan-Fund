import { neon } from '@neondatabase/serverless';
import { appOrigin, json, type Env, type User } from './env';

// Google-only sign-in: OAuth 2.0 authorization code flow with PKCE, then a server-side session.
const SESSION_COOKIE = 'kf_session';
const OAUTH_COOKIE = 'kf_oauth';
// Members visit about once a month, so a session lasts 90 days and renews when used.
const SESSION_DAYS = 90;
const RENEW_WHEN_DAYS_LEFT = 60;

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = (size = 32) => b64url(crypto.getRandomValues(new Uint8Array(size)));
const sha256Hex = async (text: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');

function readCookie(request: Request, name: string) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return decodeURIComponent(value.join('='));
  }
  return null;
}
function cookie(request: Request, env: Env, name: string, value: string, maxAge: number, path = '/') {
  const secure = appOrigin(request, env).startsWith('https://') ? '; Secure' : '';
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}
/** Only same-site relative paths, so the redirect can never send someone to another site. */
const safeRedirect = (value: string | null) => (value && /^\/(?![/\\])[^\s]*$/.test(value) ? value : '/');
const callbackUrl = (request: Request, env: Env) => `${appOrigin(request, env)}/api/auth/callback/google`;

export async function startGoogle(request: Request, env: Env) {
  const url = new URL(request.url);
  // Real client ids end in .apps.googleusercontent.com; anything else would only show Google's "client not found" page.
  if (!/\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID || '') || !env.GOOGLE_CLIENT_SECRET) {
    console.error('Google sign-in is not configured: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET');
    return new Response(null, { status: 302, headers: { location: '/?auth_error=setup' } });
  }
  const state = randomToken();
  const verifier = randomToken(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const google = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callbackUrl(request, env), response_type: 'code',
    scope: 'openid email profile', state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account',
    ...(url.searchParams.get('login_hint') ? { login_hint: url.searchParams.get('login_hint')! } : {}),
  }).toString();
  const pending = JSON.stringify({ state, verifier, redirect: safeRedirect(url.searchParams.get('redirect')) });
  return new Response(null, { status: 302, headers: { location: google.toString(), 'set-cookie': cookie(request, env, OAUTH_COOKIE, pending, 600, '/api/auth') } });
}

type IdToken = { iss: string; aud: string; sub: string; exp: number; email?: string; email_verified?: boolean; name?: string; picture?: string };

export async function finishGoogle(request: Request, env: Env) {
  const url = new URL(request.url);
  const fail = (code: string) => new Response(null, { status: 302, headers: [['location', `/?auth_error=${code}`], ['set-cookie', cookie(request, env, OAUTH_COOKIE, '', 0, '/api/auth')]] });
  let pending: { state: string; verifier: string; redirect: string };
  try { pending = JSON.parse(readCookie(request, OAUTH_COOKIE) || ''); } catch { return fail('expired'); }
  if (url.searchParams.get('error')) return fail('cancelled');
  const code = url.searchParams.get('code');
  if (!code || url.searchParams.get('state') !== pending.state) return fail('state');

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: callbackUrl(request, env), grant_type: 'authorization_code', code_verifier: pending.verifier }),
  });
  if (!tokenResponse.ok) return fail('exchange');
  const { id_token } = await tokenResponse.json<{ id_token?: string }>();
  // The ID token came straight from Google's token endpoint over TLS, so its signature need not be re-checked (OIDC Core 3.1.3.7).
  let claims: IdToken;
  try { claims = JSON.parse(atob(id_token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return fail('token'); }
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || claims.exp * 1000 < Date.now()) return fail('token');
  if (!claims.email || !claims.email_verified) return fail('email');

  const sql = neon(env.DATABASE_URL);
  const email = claims.email.toLowerCase();
  const name = (claims.name || '').slice(0, 100);
  const picture = claims.picture || '';
  type Row = { id: string; disabled: boolean };
  // 1. Google account already linked (all users migrated from Nhost are).
  let [user] = await sql.query(`select u.id, u.disabled from auth.accounts a join auth.users u on u.id = a.user_id where a.provider = 'google' and a.provider_user_id = $1`, [claims.sub]) as Row[];
  // 2. Same Google-verified email: link this Google account to that user.
  if (!user) {
    [user] = await sql.query(`select id, disabled from auth.users where lower(email) = $1 limit 1`, [email]) as Row[];
    // 3. Nobody yet: create the user.
    if (!user) [user] = await sql.query(`insert into auth.users(email, email_verified, display_name, avatar_url) values ($1, true, $2, $3) returning id, disabled`, [email, name, picture]) as Row[];
    await sql.query(`insert into auth.accounts(provider, provider_user_id, user_id) values ('google', $1, $2) on conflict do nothing`, [claims.sub, user.id]);
  }
  if (user.disabled) return fail('disabled');
  await sql.query(`update auth.users set email = coalesce(email, $2), email_verified = true, display_name = case when display_name = '' then $3 else display_name end, avatar_url = $4, updated_at = now() where id = $1`, [user.id, email, name, picture]);
  return startSession(request, env, user.id, pending.redirect);
}

async function startSession(request: Request, env: Env, userId: string, redirect: string) {
  const token = randomToken();
  await neon(env.DATABASE_URL).query(
    `insert into auth.sessions(token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))`,
    [await sha256Hex(token), userId, SESSION_DAYS],
  );
  const headers = new Headers({ location: redirect });
  headers.append('set-cookie', cookie(request, env, SESSION_COOKIE, token, SESSION_DAYS * 86400));
  headers.append('set-cookie', cookie(request, env, OAUTH_COOKIE, '', 0, '/api/auth'));
  return new Response(null, { status: 302, headers });
}

/** The signed-in user, or null. Renews the session when it is being used. */
export async function currentUser(request: Request, env: Env): Promise<{ user: User; renew?: string } | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token || token.length > 100) return null;
  const sql = neon(env.DATABASE_URL);
  const [row] = await sql.query(
    `select u.id, u.email, u.display_name, u.avatar_url, s.expires_at < now() + make_interval(days => $2) as renew
       from auth.sessions s join auth.users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now() and not u.disabled`,
    [await sha256Hex(token), RENEW_WHEN_DAYS_LEFT],
  ) as (User & { renew: boolean })[];
  if (!row) return null;
  const { renew, ...user } = row;
  if (!renew) return { user };
  await sql.query(`update auth.sessions set expires_at = now() + make_interval(days => $2) where token_hash = $1`, [await sha256Hex(token), SESSION_DAYS]);
  return { user, renew: cookie(request, env, SESSION_COOKIE, token, SESSION_DAYS * 86400) };
}

export async function signOut(request: Request, env: Env) {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await neon(env.DATABASE_URL).query('delete from auth.sessions where token_hash = $1', [await sha256Hex(token)]);
  return json({ ok: true }, 200, { 'set-cookie': cookie(request, env, SESSION_COOKIE, '', 0) });
}
