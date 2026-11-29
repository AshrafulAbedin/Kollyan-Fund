import { currentMonth, emptyData, monthsBetween, today } from './domain';
import type { FundData } from './domain';
export const DEMO_USER = 'demo-admin';
const STORAGE_KEY = 'kollyan-demo-v1';
export function createDemo(): FundData {
  const data = emptyData(); const month = currentMonth(); const year = month.slice(0, 4); const start = `${year}-01-01`;
  data.groups = [{ id: 'demo-group', name: 'Shamsul Haq Mollah Bari', description: 'A little from each of us. A stronger tomorrow for all of us.', category: 'Residential', is_public: false, contribution: 1000, monthly_target: 6000, base_savings: 18000, tracking_start: start, created_at: start }];
  data.memberships = [{ id: 'demo-membership', group_id: 'demo-group', user_id: DEMO_USER, family_id: 'family-1', role: 'admin' }];
  const names = ['Abdul Karim', 'Abdul Rahman', 'Abu Bakar', 'Jamal Uddin', 'Kamal Hossain', 'Shamsul Haq'];
  data.families = names.map((name, i) => ({ id: `family-${i + 1}`, group_id: 'demo-group', name: `${name} Family`, start_month: start, archived_at: null }));
  for (const m of monthsBetween(start, month)) data.families.forEach((f, i) => { if (m < month || i < 4) data.payments.push({ id: `${f.id}-${m}`, group_id: f.group_id, family_id: f.id, month: m, status: 'paid', amount: 1000, paid_on: m < month ? m.slice(0, 7) + '-05' : today() }); });
  data.entries = [{ id: 'demo-expense', group_id: 'demo-group', kind: 'expense', purpose: 'Family medical support', amount: 7500, occurred_on: `${year}-01-06`, notes: 'Support from our shared welfare fund.', created_at: start }, { id: 'demo-addition', group_id: 'demo-group', kind: 'addition', purpose: 'Annual family contribution', amount: 5000, occurred_on: `${year}-01-03`, notes: 'An additional contribution to the fund.', created_at: start }];
  return data;
}
export function readDemo(): FundData { try { const saved = localStorage.getItem(STORAGE_KEY); return saved ? JSON.parse(saved) : createDemo(); } catch { return createDemo(); } }
export function saveDemo(data: FundData) { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
