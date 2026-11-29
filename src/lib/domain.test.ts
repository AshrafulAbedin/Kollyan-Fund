import { describe, expect, it } from 'vitest';
import { addMonths, annualReady, balance, currentMonth, DEFAULT_CONTRIBUTION, DEFAULT_TARGET, firstOverdue, planCarryForwardPayments, planPaymentRange, safeUrl, today, validatePayment } from './domain';
import type { Family, Group, Payment } from './domain';
const group: Group = { id: 'g', name: 'Test', description: '', category: 'Residential', is_public: false, contribution: DEFAULT_CONTRIBUTION, monthly_target: DEFAULT_TARGET, base_savings: -500, tracking_start: '2025-01-01', created_at: '' };
const family: Family = { id: 'f', group_id: 'g', name: 'Family', start_month: '2025-02-01', archived_at: null };
const payment: Payment = { id: 'p', group_id: 'g', family_id: 'f', month: '2025-02-01', status: 'paid', amount: 1000, paid_on: '2025-02-01' };
describe('fund rules', () => {
  it('defaults to ৳1,000 per family and a separate ৳6,000 target', () => { expect(DEFAULT_CONTRIBUTION).toBe(1000); expect(DEFAULT_TARGET).toBe(6000); expect({ ...group, monthly_target: 12000 }.contribution).toBe(1000); });
  it('supports negative base savings and scopes all balance entries', () => { expect(balance(group, [], [])).toBe(-500); expect(balance(group, [payment, { ...payment, group_id: 'other' }], [{ id: 'e', group_id: 'g', kind: 'expense', amount: 200, purpose: '', occurred_on: '', notes: '', created_at: '' }, { id: 'a', group_id: 'g', kind: 'addition', amount: 50, purpose: '', occurred_on: '', notes: '', created_at: '' }])).toBe(350); });
  it('blocks a later payment when an earlier month is missing or pending', () => { expect(firstOverdue(family, group, [], '2025-03-01')).toBe('2025-02-01'); expect(firstOverdue(family, group, [{ ...payment, status: 'pending' }], '2025-03-01')).toBe('2025-02-01'); });
  it('does not invent obligations before family assignment', () => { expect(firstOverdue(family, group, [], '2025-02-01')).toBeUndefined(); expect(firstOverdue(family, group, [payment], '2025-03-01')).toBeUndefined(); });
  it('requires the year to end and every applicable payment to be complete', () => { const f = { ...family, start_month: '2025-12-01' }; const p = { ...payment, month: '2025-12-01' }; expect(annualReady(2025, group, [f], [p], '2025-12-31')).toBe(false); expect(annualReady(2025, group, [f], [], '2026-01-01')).toBe(false); expect(annualReady(2025, group, [f], [p], '2026-01-01')).toBe(true); });
  it('rejects unsafe external links', () => { expect(safeUrl('javascript:alert(1)')).toBe(false); expect(safeUrl('https://example.com/report')).toBe(true); });
  it('prevents a pending reversal beneath a later paid month', () => { expect(() => validatePayment(family, group, [payment, { ...payment, id: 'later', month: '2025-03-01' }], { ...payment, status: 'pending' })).toThrow('LATER_PAYMENT_EXISTS'); });
  it('rejects future payments beyond advance window and invalid amounts', () => { expect(() => validatePayment(family, group, [], { ...payment, month: '2099-01-01' })).toThrow('FUTURE_PAYMENT'); expect(() => validatePayment(family, group, [], { ...payment, amount: -1 })).toThrow('INVALID_AMOUNT'); });
  it('plans multi-month and advance payment ranges sequentially while enforcing overdue-first', () => {
    const start = currentMonth();
    const advanceEnd = addMonths(start, 3);
    const currentFamily: Family = { ...family, start_month: start };
    const planned = planPaymentRange([currentFamily], { ...group, tracking_start: start }, [], { startMonth: start, endMonth: advanceEnd, amount: 1000, paidOn: today(), status: 'paid' });
    expect(planned.map(p => p.values.month)).toEqual([start, addMonths(start, 1), addMonths(start, 2), advanceEnd]);
    expect(() => planPaymentRange([currentFamily], { ...group, tracking_start: start }, [], { startMonth: addMonths(start, 1), endMonth: advanceEnd, amount: 1000, paidOn: today(), status: 'paid' })).toThrow('OVERDUE_FIRST');
  });
  it('carries surplus amounts over ৳1,000 into following months and tops up partial months', () => {
    const start = currentMonth();
    const currentFamily: Family = { ...family, start_month: start };
    const currentGroup: Group = { ...group, tracking_start: start };
    const firstWave = planCarryForwardPayments(currentFamily, currentGroup, [], { startMonth: start, totalAmount: 2400, paidOn: today() });
    expect(firstWave.map(op => [op.values.month, op.values.amount])).toEqual([
      [start, 1000],
      [addMonths(start, 1), 1000],
      [addMonths(start, 2), 400],
    ]);
    const existingPayments: Payment[] = firstWave.map((op, i) => ({ id: `p-${i}`, ...op.values }));
    const topUpWave = planCarryForwardPayments(currentFamily, currentGroup, existingPayments, {
      startMonth: addMonths(start, 1),
      totalAmount: 1600,
      paidOn: today(),
      replaceStart: false,
    });
    expect(topUpWave.map(op => [op.values.month, op.values.amount])).toEqual([
      [addMonths(start, 2), 1000],
      [addMonths(start, 3), 1000],
    ]);
  });
});
