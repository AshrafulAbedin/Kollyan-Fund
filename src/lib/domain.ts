export type Language = 'en' | 'bn';
export type Category = 'Residential' | 'Office' | 'Sports' | 'Club' | 'Religion' | 'Other';
export const categories: Category[] = ['Residential', 'Office', 'Sports', 'Club', 'Religion', 'Other'];
/** contribution and monthly_target are null when the fund has no fixed amount or no target. */
export type Group = { id: string; name: string; description: string; location?: string; category: Category; is_public: boolean; contribution: number | null; monthly_target: number | null; base_savings: number; tracking_start: string; created_at: string };
export type Membership = { id: string; group_id: string; user_id: string; family_id: string | null; role: 'host' | 'admin' | 'member' };
export type Family = { id: string; group_id: string; name: string; start_month: string; archived_at: string | null };
export type Payment = { id: string; group_id: string; family_id: string; month: string; amount: number; paid_on: string; status: 'paid' | 'pending' };
export type Entry = { id: string; group_id: string; family_id?: string | null; kind: 'expense' | 'addition'; purpose: string; amount: number; occurred_on: string; notes: string; created_at: string };
export type Asset = { id: string; group_id: string; kind: 'document' | 'gallery'; title: string; path: string | null; url: string | null; created_at: string };
export type JoinRequest = { id: string; group_id: string; user_id: string; family_id: string; display_name: string; status: 'pending' | 'approved' | 'rejected'; created_at: string };
export type Invitation = { id: string; group_id: string; code: string; expires_at: string; revoked_at: string | null; created_at?: string; use_count?: number };
/** Letters and digits used for invite codes: no 0/O or 1/I look-alikes. Must match nhost/008_invite_codes.sql. */
export const INVITE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Time frames (minutes) an admin can choose for an invite code: 1 hour, 24 hours, 7 days. */
export const INVITE_TIME_FRAMES = [60, 1440, 10080] as const;
/** Shows an 8-character code as XXXX-XXXX. Older hexadecimal codes are shown unchanged. */
export function formatInviteCode(code: string) { return /^[2-9A-Z]{8}$/.test(code) ? `${code.slice(0, 4)}-${code.slice(4)}` : code; }
/** Demo-only generator; live codes are generated and registered by the database. */
export function randomInviteCode(taken: Iterable<string>) {
  const used = new Set(taken); const bytes = new Uint8Array(8);
  for (;;) { crypto.getRandomValues(bytes); const code = Array.from(bytes, b => INVITE_ALPHABET[b % 32]).join(''); if (/[0-9]/.test(code) && /[A-Z]/.test(code) && !used.has(code)) return code; }
}
export const isActiveInvitation = (i: Invitation, now = Date.now()) => !i.revoked_at && new Date(i.expires_at).getTime() > now;
/** Names and amounts as they were when the notification was made. Which ones are present depends on its kind. */
export type NoticeData = { group?: string; family?: string; family_id?: string; person?: string; role?: Membership['role']; purpose?: string; amount?: number; month?: string; last_month?: string };
export type Notice = { id: string; user_id: string; group_id: string; kind: string; is_read: boolean; created_at: string; data?: NoticeData };
export type FundData = { groups: Group[]; memberships: Membership[]; families: Family[]; payments: Payment[]; entries: Entry[]; assets: Asset[]; requests: JoinRequest[]; invitations: Invitation[]; notifications: Notice[] };
export const emptyData = (): FundData => ({ groups: [], memberships: [], families: [], payments: [], entries: [], assets: [], requests: [], invitations: [], notifications: [] });
export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
export const currentMonth = () => today().slice(0, 7) + '-01';
export const monthKey = (value: string) => value.slice(0, 7) + '-01';
export function addMonths(month: string, count: number): string {
  const d = new Date(monthKey(month) + 'T12:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + count);
  return d.toISOString().slice(0, 10);
}
export const maxAdvanceMonth = (now = currentMonth()) => addMonths(now, 24);
export const money = (value: number, language: Language = 'en') => `৳${new Intl.NumberFormat(language === 'bn' ? 'bn-BD' : 'en-BD', { maximumFractionDigits: 2 }).format(value)}`;
export const monthLabel = (value: string, language: Language = 'en', short = false) => new Date(value + 'T12:00:00').toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-GB', { month: short ? 'short' : 'long', year: 'numeric' });
export const dateLabel = (value: string, language: Language = 'en') => new Date(value.length === 10 ? value + 'T12:00:00' : value).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' });
export function monthsBetween(start: string, end: string): string[] {
  const result: string[] = []; let cursor = monthKey(start);
  while (cursor <= monthKey(end)) { result.push(cursor); const d = new Date(cursor + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); cursor = d.toISOString().slice(0, 10); if (result.length > 1200) throw new Error('DATE_RANGE'); }
  return result;
}
export function firstOverdue(family: Family, group: Group, payments: Payment[], targetMonth: string): string | undefined {
  const start = family.start_month > group.tracking_start ? family.start_month : group.tracking_start;
  return monthsBetween(start, targetMonth).find(month => month < targetMonth && !payments.some(p => p.group_id === group.id && p.family_id === family.id && p.month === month && p.status === 'paid'));
}
export function validatePayment(family: Family, group: Group, payments: Payment[], payment: Pick<Payment, 'month' | 'amount' | 'paid_on' | 'status'>): void {
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) throw new Error('INVALID_AMOUNT');
  if (payment.month < family.start_month || payment.month < group.tracking_start) throw new Error('BEFORE_START');
  if (payment.month > maxAdvanceMonth() || payment.paid_on > today()) throw new Error('FUTURE_PAYMENT');
  if (family.archived_at && payment.month > monthKey(family.archived_at)) throw new Error('FAMILY_ARCHIVED');
  if (payment.status === 'paid' && firstOverdue(family, group, payments, payment.month)) throw new Error('OVERDUE_FIRST');
  if (payment.status === 'pending' && payments.some(p => p.family_id === family.id && p.month > payment.month && p.status === 'paid')) throw new Error('LATER_PAYMENT_EXISTS');
}
export function planPaymentRange(
  families: Family[],
  group: Group,
  payments: Payment[],
  range: { startMonth: string; endMonth: string; amount: number; paidOn: string; status: Payment['status'] },
): { id?: string; values: Omit<Payment, 'id'> }[] {
  const start = monthKey(range.startMonth); const end = monthKey(range.endMonth);
  if (start > end) throw new Error('DATE_RANGE');
  if (!families.length) throw new Error('FAMILY_INVALID');
  const working = payments.map(p => ({ ...p }));
  const operations: { id?: string; values: Omit<Payment, 'id'> }[] = [];
  for (const family of families) {
    const minMonth = family.start_month > group.tracking_start ? family.start_month : group.tracking_start;
    const maxMonth = family.archived_at ? monthKey(family.archived_at) : '9999-12-01';
    const fStart = families.length === 1 ? start : (start < minMonth ? minMonth : start);
    const fEnd = families.length === 1 ? end : (end > maxMonth ? maxMonth : end);
    if (fStart > fEnd) {
      if (families.length === 1) validatePayment(family, group, working, { month: start, amount: range.amount, paid_on: range.paidOn, status: range.status });
      continue;
    }
    const months = monthsBetween(fStart, fEnd);
    if (range.status === 'pending') months.reverse();
    for (const m of months) {
      const values: Omit<Payment, 'id'> = { group_id: group.id, family_id: family.id, month: m, amount: range.amount, paid_on: range.paidOn, status: range.status };
      validatePayment(family, group, working, values);
      const existing = working.find(p => p.group_id === group.id && p.family_id === family.id && p.month === m);
      if (existing) { Object.assign(existing, values); operations.push({ id: existing.id, values }); }
      else { const created = { id: `planned-${operations.length}`, ...values }; working.push(created); operations.push({ values }); }
    }
  }
  if (!operations.length) throw new Error('BEFORE_START');
  return operations;
}
export function planCarryForwardPayments(
  family: Family,
  group: Group,
  payments: Payment[],
  input: { startMonth: string; totalAmount: number; paidOn: string; monthlyRate?: number; replaceStart?: boolean },
): { id?: string; values: Omit<Payment, 'id'> }[] {
  const rate = Number(input.monthlyRate ?? group.contribution); // 0 without a fixed amount: there is no surplus to carry.
  let remaining = Math.round(Number(input.totalAmount) * 100) / 100;
  if (!Number.isFinite(remaining) || remaining <= 0 || !(rate > 0)) throw new Error('INVALID_AMOUNT');
  const targetStart = monthKey(input.startMonth);
  const overdue = firstOverdue(family, group, payments, targetStart);
  let cursor = overdue || targetStart;
  const replaceStart = input.replaceStart ?? true;
  const working = payments.map(p => ({ ...p }));
  const operations: { id?: string; values: Omit<Payment, 'id'> }[] = [];
  let guard = 0;
  while (remaining > 0.001) {
    if (++guard > 240) throw new Error('DATE_RANGE');
    const existing = working.find(p => p.group_id === group.id && p.family_id === family.id && p.month === cursor);
    const isTargetStart = cursor === targetStart && replaceStart;
    if (!isTargetStart && existing?.status === 'paid' && Number(existing.amount) >= rate) {
      cursor = addMonths(cursor, 1);
      continue;
    }
    const priorPaid = !isTargetStart && existing?.status === 'paid' ? Number(existing.amount) : 0;
    const room = Math.max(0, Math.round((rate - priorPaid) * 100) / 100);
    const allocated = Math.min(remaining, room || rate);
    const nextAmount = Math.round((priorPaid + allocated) * 100) / 100;
    const values: Omit<Payment, 'id'> = {
      group_id: group.id,
      family_id: family.id,
      month: cursor,
      amount: nextAmount,
      paid_on: input.paidOn,
      status: 'paid',
    };
    validatePayment(family, group, working, values);
    if (existing) {
      Object.assign(existing, values);
      operations.push({ id: existing.id.startsWith('planned-') ? undefined : existing.id, values });
    } else {
      const created = { id: `planned-${operations.length}`, ...values };
      working.push(created);
      operations.push({ values });
    }
    remaining = Math.round((remaining - allocated) * 100) / 100;
    cursor = addMonths(cursor, 1);
  }
  return operations;
}
export function balance(group: Group, payments: Payment[], entries: Entry[]): number {
  return Number(group.base_savings) + payments.filter(p => p.group_id === group.id && p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0) + entries.filter(e => e.group_id === group.id).reduce((s, e) => s + (e.kind === 'addition' ? 1 : -1) * Number(e.amount), 0);
}
export function annualReady(year: number, group: Group, families: Family[], payments: Payment[], now = today()): boolean {
  if (year >= Number(now.slice(0, 4)) || `${year}-12-01` < group.tracking_start) return false;
  const applicable = families.filter(f => f.group_id === group.id && f.start_month <= `${year}-12-01` && (!f.archived_at || f.archived_at.slice(0, 7) >= `${year}-01`));
  return applicable.length > 0 && applicable.every(f => monthsBetween([`${year}-01-01`, f.start_month, group.tracking_start].sort().at(-1)!, f.archived_at && f.archived_at.slice(0, 7) < `${year}-12` ? monthKey(f.archived_at) : `${year}-12-01`).every(m => payments.some(p => p.group_id === group.id && p.family_id === f.id && p.month === m && p.status === 'paid')));
}
export function safeUrl(url: string): boolean { try { return new URL(url).protocol === 'https:'; } catch { return false; } }
export function validateFile(file: File, kind: Asset['kind']): void {
  const types = kind === 'gallery' ? ['image/jpeg', 'image/png'] : ['application/pdf', 'image/jpeg', 'image/png', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if (!types.includes(file.type) || !/\.(pdf|png|jpe?g|docx?)$/i.test(file.name) || (kind === 'gallery' && !/\.(png|jpe?g)$/i.test(file.name))) throw new Error('FILE_TYPE');
  if (file.size > 10 * 1024 * 1024 || file.size === 0) throw new Error('FILE_SIZE');
}
