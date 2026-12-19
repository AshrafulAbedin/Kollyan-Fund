import { neon } from '@neondatabase/serverless';
import { json, type Env, type User } from './env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/members?group=<id>: name and email of the group's members and of people asking to join. Admins and the host only. */
export async function listMembers(request: Request, env: Env, user: User) {
  const group = new URL(request.url).searchParams.get('group') || '';
  if (!UUID.test(group)) return json({ error: 'INVALID_BODY' }, 400);
  const sql = neon(env.DATABASE_URL);
  const [admin] = await sql.query(`select 1 from public.memberships where group_id = $1 and user_id = $2 and role in ('admin', 'host')`, [group, user.id]);
  if (!admin) return json({ error: 'ADMIN_ONLY' }, 403);
  const members = await sql.query(
    `select u.id, u.display_name as name, u.email from auth.users u
      where u.id in (select user_id from public.memberships where group_id = $1
                     union select user_id from public.join_requests where group_id = $1 and status = 'pending')
      order by u.id`, [group]);
  return json({ members });
}
