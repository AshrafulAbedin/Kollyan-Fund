export interface Env {
  /** Neon connection string. Secret: set with `wrangler secret put DATABASE_URL`, or in .dev.vars locally. */
  DATABASE_URL: string;
  GOOGLE_CLIENT_ID: string;
  /** Secret. */
  GOOGLE_CLIENT_SECRET: string;
  /** Public origin of the site, e.g. https://kollyan-fund.example.workers.dev. Locally the Vite address. */
  APP_ORIGIN?: string;
  ASSETS: Fetcher;
  /** Uploaded documents and gallery photos, keyed by file id. */
  FILES: KVNamespace;
}

export type User = { id: string; email: string | null; display_name: string; avatar_url: string };

export const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

/** The session shape kollyan_api expects (kept from Hasura); it runs as the restricted kollyan_member role, so row security applies. */
export const hasuraSession = (userId: string) => JSON.stringify({ 'x-hasura-role': 'user', 'x-hasura-user-id': userId });

/** Postgres raises codes such as OVERDUE_FIRST or ADMIN_ONLY; pass those to the UI, hide anything else. */
export function databaseError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (/^[A-Z][A-Z_]+(:.*)?$/.test(message)) return json({ error: message }, 400);
  // Constraint and validation messages the UI already knows how to explain.
  if (/violates|invalid input|duplicate key|out of range|not-null/i.test(message)) return json({ error: message }, 400);
  console.error('database error', message);
  return json({ error: 'SERVER_ERROR' }, 500);
}

export const appOrigin = (request: Request, env: Env) => env.APP_ORIGIN || new URL(request.url).origin;
