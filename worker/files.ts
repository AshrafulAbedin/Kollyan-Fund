import { neon } from '@neondatabase/serverless';
import { databaseError, hasuraSession, json, type Env, type User } from './env';

// Uploaded documents and gallery photos live in Workers KV, keyed by the file id in the asset's path
// ("<group id>/<file id>.<ext>"). Postgres keeps the asset row; membership there decides who may read.
const MAX_SIZE = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const fileKey = (path: string) => path.split('/')[1]?.split('.')[0] || '';
const extension = (path: string) => path.split('.').pop()!.toLowerCase();

/** The bytes must really be the type the name claims, so a renamed file cannot slip through. */
function matchesType(bytes: Uint8Array, ext: string) {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (ext === 'pdf') return starts(0x25, 0x50, 0x44, 0x46);
  if (ext === 'png') return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (ext === 'jpg' || ext === 'jpeg') return starts(0xff, 0xd8, 0xff);
  if (ext === 'docx') return starts(0x50, 0x4b, 0x03, 0x04);
  if (ext === 'doc') return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  return false;
}

/** POST /api/files?group=&kind=&title=&name= with the raw file as the body. Admins only. */
export async function uploadFile(request: Request, env: Env, user: User) {
  const params = new URL(request.url).searchParams;
  const group = params.get('group') || '', kind = params.get('kind') || '', title = (params.get('title') || '').trim();
  const ext = (params.get('name') || '').split('.').pop()!.toLowerCase();
  if (!UUID.test(group) || !['document', 'gallery'].includes(kind) || title.length < 1 || title.length > 150) return json({ error: 'INVALID_BODY' }, 400);
  if (!TYPES[ext] || (kind === 'gallery' && !['png', 'jpg', 'jpeg'].includes(ext)) || request.headers.get('content-type') !== TYPES[ext]) return json({ error: 'FILE_TYPE' }, 400);
  if (Number(request.headers.get('content-length') || 0) > MAX_SIZE) return json({ error: 'FILE_SIZE' }, 413);

  const sql = neon(env.DATABASE_URL);
  const [admin] = await sql.query(`select 1 from public.memberships where group_id = $1 and user_id = $2 and role in ('admin', 'host')`, [group, user.id]);
  if (!admin) return json({ error: 'ADMIN_ONLY' }, 403);

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_SIZE) return json({ error: 'FILE_SIZE' }, 413);
  if (!matchesType(bytes, ext)) return json({ error: 'FILE_TYPE' }, 400);

  const key = crypto.randomUUID();
  const path = `${group}/${key}.${ext}`;
  await env.FILES.put(key, bytes, { metadata: { type: TYPES[ext] } });
  try {
    // The asset row goes through kollyan_api, so the database's own admin and shape checks still apply.
    const [row] = await sql.query('select result from public.kollyan_api($1, $2::jsonb, $3::json)',
      ['insert', JSON.stringify({ table: 'assets', values: { group_id: group, kind, title, path, url: null } }), hasuraSession(user.id)]) as { result: unknown }[];
    return json({ result: row?.result ?? null }, 201);
  } catch (error) {
    await env.FILES.delete(key);
    return databaseError(error);
  }
}

/** GET /api/files/<asset id>: any member of the asset's group. */
export async function downloadFile(env: Env, user: User, assetId: string) {
  if (!UUID.test(assetId)) return json({ error: 'NOT_FOUND' }, 404);
  const [asset] = await neon(env.DATABASE_URL).query(
    `select a.path, a.title from public.assets a join public.memberships m on m.group_id = a.group_id and m.user_id = $2
      where a.id = $1 and a.path is not null`, [assetId, user.id]) as { path: string; title: string }[];
  if (!asset) return json({ error: 'NOT_FOUND' }, 404);
  const file = await env.FILES.get(fileKey(asset.path), 'stream');
  if (!file) return json({ error: 'FILE_MISSING' }, 404);
  const ext = extension(asset.path);
  const type = TYPES[ext] || 'application/octet-stream';
  const inline = ['pdf', 'png', 'jpg', 'jpeg'].includes(ext);
  const filename = `${asset.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 80) || 'file'}.${ext}`;
  const headers: Record<string, string> = {
    'content-type': type,
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
    'cache-control': 'private, max-age=3600',
    'x-content-type-options': 'nosniff',
  };
  // Images never need scripts; PDFs are left alone because Chrome's viewer will not open in a sandbox.
  if (ext !== 'pdf') headers['content-security-policy'] = "default-src 'none'; img-src 'self'; sandbox";
  return new Response(file, { headers });
}

/** Paths of files a database call is about to delete, so their stored bytes can go too. */
export async function filesToDelete(env: Env, operation: string, payload: Record<string, unknown>): Promise<string[]> {
  const sql = neon(env.DATABASE_URL);
  if (operation === 'delete' && payload.table === 'assets' && UUID.test(String(payload.id))) {
    return (await sql.query('select path from public.assets where id = $1 and path is not null', [payload.id]) as { path: string }[]).map(r => r.path);
  }
  const args = (payload.args || {}) as Record<string, unknown>;
  if (operation === 'rpc' && payload.name === 'delete_group' && UUID.test(String(args.p_group))) {
    return (await sql.query('select path from public.assets where group_id = $1 and path is not null', [args.p_group]) as { path: string }[]).map(r => r.path);
  }
  return [];
}

export const deleteFiles = (env: Env, paths: string[]) => Promise.all(paths.map(path => env.FILES.delete(fileKey(path))));
