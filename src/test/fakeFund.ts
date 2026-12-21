// Test-only stand-in for the backend: a sample fund in memory behind the same calls as src/lib/api.ts.
// Nothing in the app imports this file, so it never reaches a build.
//   vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), ...(await import('./test/fakeFund')).fakeApi }));
import { currentMonth, emptyData, INVITE_ALPHABET, INVITE_TIME_FRAMES, monthsBetween, planPaymentRange, today, validatePayment } from '../lib/domain';
import type { FundData, Group, Membership, Payment } from '../lib/domain';
import type { AppUser } from '../lib/api';

export const TEST_USER = 'user-one';
export const TEST_GROUP = 'group-one';
type Values = Record<string, unknown>;

export function sampleFund(): FundData {
  const data = emptyData(); const month = currentMonth(); const year = month.slice(0, 4); const start = `${year}-01-01`;
  data.groups = [{ id: TEST_GROUP, name: 'Shamsul Haq Mollah Bari', description: 'A little from each of us. A stronger tomorrow for all of us.', category: 'Residential', is_public: false, contribution: 1000, monthly_target: 6000, base_savings: 18000, tracking_start: start, created_at: start }];
  data.memberships = [{ id: 'membership-1', group_id: TEST_GROUP, user_id: TEST_USER, family_id: 'family-1', role: 'host' }];
  const names = ['Abdul Karim', 'Abdul Rahman', 'Abu Bakar', 'Jamal Uddin', 'Kamal Hossain', 'Shamsul Haq'];
  data.families = names.map((name, i) => ({ id: `family-${i + 1}`, group_id: TEST_GROUP, name: `${name} Family`, start_month: start, archived_at: null }));
  for (const m of monthsBetween(start, month)) data.families.forEach((f, i) => { if (m < month || i < 4) data.payments.push({ id: `${f.id}-${m}`, group_id: f.group_id, family_id: f.id, month: m, status: 'paid', amount: 1000, paid_on: m < month ? m.slice(0, 7) + '-05' : today() }); });
  data.entries = [{ id: 'expense-1', group_id: TEST_GROUP, kind: 'expense', purpose: 'Family medical support', amount: 7500, occurred_on: `${year}-01-06`, notes: 'Support from our shared welfare fund.', created_at: start }, { id: 'addition-1', group_id: TEST_GROUP, kind: 'addition', purpose: 'Annual family contribution', amount: 5000, occurred_on: `${year}-01-03`, notes: 'An additional contribution to the fund.', created_at: start }];
  return data;
}

type PublicGroup = Pick<Group, 'id' | 'name' | 'description' | 'category'>;
let fund = sampleFund(); let signedIn = true; let publicGroups: PublicGroup[] = [];
/** What the server currently holds. */
export const readFund = (): FundData => structuredClone(fund);
/** Replaces the server's data; call it in beforeEach. */
export function resetFund(data: FundData = sampleFund(), options: { signedIn?: boolean; publicGroups?: PublicGroup[] } = {}) { fund = structuredClone(data); signedIn = options.signedIn ?? true; publicGroups = options.publicGroups || []; }

const fail = (code: string): never => { throw new Error(code); };
const role = (group: string) => fund.memberships.find(m => m.group_id === group && m.user_id === TEST_USER)?.role;
const needAdmin = (group: string) => { if (!['admin', 'host'].includes(role(group) || '')) fail('ADMIN_ONLY'); };
const needHost = (group: string) => { if (role(group) !== 'host') fail('HOST_ONLY'); };
const rowsOf = (table: string) => fund[(table === 'join_requests' ? 'requests' : table) as keyof FundData] as unknown as Values[];
const member = (id: unknown): Membership => fund.memberships.find(m => m.id === id) || fail('ADMIN_ONLY');
const withoutGroup = (group: string) => { for (const table of ['notifications', 'invitations', 'requests', 'assets', 'entries', 'payments', 'memberships', 'families'] as const) (fund[table] as unknown[]) = fund[table].filter(row => row.group_id !== group); fund.groups = fund.groups.filter(g => g.id !== group); };

function write(table: string, values: Values, id?: string) {
  const rows = rowsOf(table); const existing = rows.find(row => row.id === id); const next: Values = { ...existing, ...values };
  needAdmin(String(table === 'groups' ? id : next.group_id));
  if (table === 'payments') validatePayment(fund.families.find(f => f.id === next.family_id)!, fund.groups.find(g => g.id === next.group_id)!, fund.payments, next as unknown as Payment);
  if (existing) Object.assign(existing, values); else rows.push({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...values });
}

const procedures: Record<string, (args: Values) => unknown> = {
  create_group(args) {
    const id = crypto.randomUUID();
    fund.groups.push({ id, name: String(args.p_name), description: String(args.p_description || ''), category: args.p_category as Group['category'], is_public: !!args.p_public, contribution: null, monthly_target: null, base_savings: 0, tracking_start: String(args.p_start), created_at: new Date().toISOString() });
    fund.memberships.push({ id: crypto.randomUUID(), group_id: id, user_id: TEST_USER, family_id: null, role: 'host' });
    return id;
  },
  delete_group(args) { needHost(String(args.p_group)); withoutGroup(String(args.p_group)); },
  discover_groups: args => publicGroups.filter(g => g.name.toLowerCase().includes(String(args.p_search || '').toLowerCase()) && ['all', g.category].includes(String(args.p_category))),
  join_family_options: args => fund.families.filter(f => f.group_id === args.p_group).map(({ id, name }) => ({ id, name })),
  accept_invitation(args) {
    const code = String(args.p_code).replace(/-/g, '');
    const found = fund.invitations.find(i => i.code === code && !i.revoked_at && i.expires_at > new Date().toISOString()) || fail('INVITE_INVALID');
    if (role(found.group_id)) fail('ALREADY_MEMBER');
    fund.memberships.push({ id: crypto.randomUUID(), group_id: found.group_id, user_id: TEST_USER, family_id: null, role: 'member' });
    return found.group_id;
  },
  record_payment_range(args) {
    needAdmin(String(args.p_group));
    const group = fund.groups.find(g => g.id === args.p_group)!;
    const families = (args.p_families as string[]).map(id => fund.families.find(f => f.id === id && f.group_id === group.id) || fail('FAMILY_INVALID'));
    const planned = planPaymentRange(families, group, fund.payments, { startMonth: String(args.p_start_month), endMonth: String(args.p_end_month), amount: Number(args.p_amount), paidOn: String(args.p_paid_on), status: (args.p_status as Payment['status']) || 'paid' });
    for (const { values } of planned) {
      const existing = fund.payments.find(p => p.family_id === values.family_id && p.month === values.month);
      if (existing) Object.assign(existing, values); else fund.payments.push({ id: crypto.randomUUID(), ...values });
    }
    return planned.length;
  },
  delete_family(args) {
    const family = fund.families.find(f => f.id === args.p_family) || fail('ADMIN_ONLY'); needAdmin(family.group_id);
    if (fund.memberships.some(m => m.family_id === family.id)) fail('FAMILY_HAS_MEMBERS');
    fund.entries = fund.entries.filter(e => e.family_id !== family.id); fund.payments = fund.payments.filter(p => p.family_id !== family.id);
    fund.requests = fund.requests.filter(r => r.family_id !== family.id); fund.families = fund.families.filter(f => f.id !== family.id);
  },
  archive_family(args) {
    const family = fund.families.find(f => f.id === args.p_family) || fail('ADMIN_ONLY'); needAdmin(family.group_id);
    if (fund.memberships.some(m => m.family_id === family.id)) fail('FAMILY_HAS_MEMBERS');
    family.archived_at = today();
  },
  update_membership(args) {
    const m = member(args.p_membership); needAdmin(m.group_id);
    if (args.p_role !== m.role) { if (m.role === 'host' || args.p_role === 'host') fail('HOST_PROTECTED'); needHost(m.group_id); }
    Object.assign(m, { family_id: args.p_family, role: args.p_role });
  },
  remove_membership(args) {
    const m = member(args.p_membership); needAdmin(m.group_id);
    if (m.user_id === TEST_USER) fail('SELF_REMOVAL_BLOCKED'); if (m.role === 'host') fail('HOST_PROTECTED'); if (m.role === 'admin') needHost(m.group_id);
    fund.memberships = fund.memberships.filter(x => x.id !== m.id);
  },
  transfer_host(args) {
    const m = member(args.p_membership); needHost(m.group_id); if (m.user_id === TEST_USER) fail('ALREADY_HOST');
    fund.memberships.forEach(x => { if (x.group_id === m.group_id && x.role === 'host') x.role = 'admin'; }); m.role = 'host';
  },
  create_invitation(args) {
    needAdmin(String(args.p_group)); if (!(INVITE_TIME_FRAMES as readonly number[]).includes(Number(args.p_minutes))) fail('INVALID_EXPIRY');
    const now = new Date().toISOString(); const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => INVITE_ALPHABET[b % 32]).join('');
    fund.invitations.forEach(i => { if (i.group_id === args.p_group && !i.revoked_at) i.revoked_at = now; });
    fund.invitations.push({ id: crypto.randomUUID(), group_id: String(args.p_group), code, created_at: now, expires_at: new Date(Date.now() + Number(args.p_minutes) * 60000).toISOString(), revoked_at: null, use_count: 0 });
    return code;
  },
  mark_notifications_read() { fund.notifications.forEach(n => { if (n.user_id === TEST_USER) n.is_read = true; }); },
  authorize_annual_report() {},
};

/** Spread over the real module in vi.mock, so anything not faked here keeps its real behaviour. */
export const fakeApi = {
  initializeAuth: async (): Promise<AppUser | null> => signedIn ? { id: TEST_USER, email: 'host@example.com', displayName: 'Host Person' } : null,
  fetchMembers: async () => fund.memberships.map(m => ({ id: m.user_id, name: '', email: `${m.user_id}@example.com` })),
  fundRequest: async (operation: string, payload: Values = {}): Promise<unknown> => {
    const { table, field, value, id, name } = payload as Record<string, string>;
    if (operation === 'read') return structuredClone(rowsOf(table).filter(row => !field || row[field] === value));
    if (operation === 'insert' || operation === 'update') return write(table, payload.values as Values, id);
    if (operation === 'delete') {
      needAdmin(String(rowsOf(table).find(row => row.id === id)?.group_id));
      const key = (table === 'join_requests' ? 'requests' : table) as keyof FundData; (fund[key] as unknown[]) = fund[key].filter(row => row.id !== id); return;
    }
    return structuredClone((procedures[name] || (() => fail(`No fake for ${name}`)))((payload.args || {}) as Values));
  },
};
