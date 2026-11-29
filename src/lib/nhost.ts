import { createClient } from '@nhost/nhost-js';
import { generatePKCEPair } from '@nhost/nhost-js/auth';

const subdomain = import.meta.env.VITE_NHOST_SUBDOMAIN;
const region = import.meta.env.VITE_NHOST_REGION;
export const nhost = subdomain && region ? createClient({ subdomain, region }) : null;
export type AppUser = { id: string; email?: string };
const verifierKey = 'kollyan-google-pkce';
let initialization: Promise<void> | undefined;

const LOCAL_AUTH_ORIGIN = 'http://127.0.0.1:5173';
const isLocalLoopback = () =>
  typeof window !== 'undefined' &&
  (location.hostname === 'localhost' || location.hostname === '127.0.0.1') &&
  !/jsdom/i.test(navigator.userAgent);

export async function signInGoogle(email?: string) {
  if (!nhost) throw new Error('NOT_CONNECTED');
  if (isLocalLoopback() && location.origin !== LOCAL_AUTH_ORIGIN) {
    const target = new URL(LOCAL_AUTH_ORIGIN + '/');
    target.searchParams.set('google_signin', '1');
    if (email) target.searchParams.set('login_hint', email);
    location.replace(target.toString());
    return;
  }
  const { verifier, challenge } = await generatePKCEPair();
  sessionStorage.setItem(verifierKey, JSON.stringify({ verifier, created: Date.now() }));
  const redirectOrigin = isLocalLoopback() ? LOCAL_AUTH_ORIGIN : location.origin;
  const url = nhost.auth.signInProviderURL('google', {
    redirectTo: redirectOrigin + '/', codeChallenge: challenge,
    upstreamParams: { prompt: 'select_account', ...(email ? { login_hint: email } : {}) },
  });
  location.assign(url);
}

export function initializeAuth(): Promise<void> {
  return initialization ??= (async () => {
    if (isLocalLoopback() && location.origin !== LOCAL_AUTH_ORIGIN) {
      const target = new URL(location.href);
      target.protocol = 'http:';
      target.hostname = '127.0.0.1';
      target.port = '5173';
      location.replace(target.toString());
      return;
    }
    if (!nhost) return;
    const url = new URL(location.href);
    const autoSignIn = url.searchParams.get('google_signin');
    const loginHint = url.searchParams.get('login_hint') || undefined;
    if (autoSignIn) {
      url.searchParams.delete('google_signin');
      url.searchParams.delete('login_hint');
      history.replaceState(null, '', url);
      await signInGoogle(loginHint);
      return;
    }
    const code = url.searchParams.get('code');
    const failure = url.searchParams.get('error');
    // Consume sensitive callback data before rendering or making other requests.
    for (const key of ['code', 'error', 'errorDescription', 'refreshToken']) url.searchParams.delete(key);
    history.replaceState(null, '', url);
    if (failure) { sessionStorage.removeItem(verifierKey); throw new Error('Google sign-in was not completed. Please try again.'); }
    if (code) {
      const stored = sessionStorage.getItem(verifierKey);
      sessionStorage.removeItem(verifierKey);
      const pair = stored ? JSON.parse(stored) : null;
      if (!pair?.verifier || Date.now() - pair.created > 15 * 60_000) throw new Error('Sign-in expired. Please start Google sign-in again in this browser.');
      await nhost.auth.tokenExchange({ code, codeVerifier: pair.verifier });
      sessionStorage.removeItem('kollyan-demo');
    } else if (nhost.getUserSession()) await nhost.refreshSession();
  })();
}

export async function signOut() {
  if (!nhost) return;
  const session = nhost.getUserSession();
  try { if (session) await nhost.auth.signOut({ refreshToken: session.refreshToken, all: false }); }
  finally { nhost.clearSession(); }
}

export async function fundRequest<T = unknown>(operation: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!nhost) throw new Error('NOT_CONNECTED');
  const response = await nhost.graphql.request<{ kollyan_api: { result: T }[] }>({
    query: 'mutation Fund($operation: String!, $payload: jsonb!) { kollyan_api(args: {operation: $operation, payload: $payload}) { result } }',
    variables: { operation, payload },
  });
  if (response.body.errors?.length) throw new Error(response.body.errors.map(e => e.message).join('; '));
  const row = response.body.data?.kollyan_api?.[0];
  if (!row) throw new Error('Nhost fund schema is not configured. Follow nhost/README.md to apply the database and permissions.');
  return row.result;
}

export function fileIdFromPath(path: string): string {
  const id = path.split('/')[1]?.split('.')[0];
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid stored file path');
  return id;
}
