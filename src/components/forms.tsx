import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, ErrorMessage, Field, Modal } from './ui';
import { Slider } from './Slider';
import { useStore } from '../lib/store';
import { addMonths, currentMonth, dateLabel, firstOverdue, maxAdvanceMonth, money, monthKey, monthLabel, monthsBetween, planCarryForwardPayments, safeUrl, today } from '../lib/domain';
import type { Asset, Entry, Family, Payment } from '../lib/domain';

/** Amount slider settings; the fund's own fixed amount is marked when it has one. */
const sliderMax = (fixed: number | null) => Math.max(10000, (fixed ?? 0) * 10);
const sliderValue = (amount: string, fixed: number | null) => Math.min(Math.max(100, Math.round((Number(amount) || fixed || 100) / 100) * 100), sliderMax(fixed));
const sliderMarks = (fixed: number | null) => [500, fixed ?? 1000, 2000, 5000, 10000].filter((v, i, a) => a.indexOf(v) === i).map(v => ({ value: v, label: v >= 2000 && v !== fixed ? `৳${v / 1000}k` : `৳${v.toLocaleString()}` }));

export function PaymentForm({ family, month, payment, defaultPaidOn, defaultStatus, onClose }: { family: Family; month: string; payment?: Payment; defaultPaidOn?: string; defaultStatus?: Payment['status']; onClose: () => void }) {
  const { t, language, group, data, save, rpc } = useStore();
  // Null when the fund has no fixed amount: families then pay what they choose.
  const fixed = group!.contribution;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState(String(payment?.amount ?? fixed ?? ''));
  const [startMonth, setStartMonth] = useState(monthKey(month));
  const [endMonth, setEndMonth] = useState(monthKey(month));
  const [status, setStatus] = useState<Payment['status']>(payment?.status || defaultStatus || 'pending');
  const [carryForward, setCarryForward] = useState(false);
  const minMonth = family.start_month > group!.tracking_start ? family.start_month : group!.tracking_start;
  const maxMonth = family.archived_at ? monthKey(family.archived_at) : maxAdvanceMonth();
  const overdue = firstOverdue(family, group!, data.payments, startMonth);
  const rangeMonths = startMonth <= endMonth ? monthsBetween(startMonth, endMonth) : [];
  const numericAmount = Number(amount) || 0;
  const isSingleMonth = startMonth === endMonth;
  const hasSurplus = fixed !== null && isSingleMonth && numericAmount > fixed;
  const familyExpenses = data.entries.filter(e => {
    if (e.group_id !== group!.id || e.kind !== 'expense' || e.family_id !== family.id) return false;
    if (e.occurred_on.slice(0, 7) === startMonth.slice(0, 7)) return true;
    return payment?.status !== 'paid';
  }).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on));
  const familyExpenseTotal = familyExpenses.reduce((sum, e) => sum + Number(e.amount), 0);

  let carryPreview: { id?: string; values: Omit<Payment, 'id'> }[] = [];
  if (hasSurplus && carryForward) {
    try {
      carryPreview = planCarryForwardPayments(family, group!, data.payments, {
        startMonth,
        totalAmount: numericAmount,
        paidOn: payment?.paid_on || today(),
      });
    } catch {
      carryPreview = [];
    }
  }

  const totalAmount = rangeMonths.length * numericAmount;
  const hasAdvance = endMonth > currentMonth() || carryPreview.some(op => op.values.month > currentMonth());
  const applyPreset = (targetEnd: string) => {
    const clamped = targetEnd > maxMonth ? maxMonth : targetEnd < startMonth ? startMonth : targetEnd;
    setEndMonth(clamped);
    setCarryForward(false);
    if (clamped > startMonth) setStatus('paid');
  };
  const applyExpenseDeduct = () => {
    if (fixed === null || familyExpenseTotal <= 0) return;
    if (familyExpenseTotal < fixed) {
      setAmount(String(Math.round((fixed - familyExpenseTotal) * 100) / 100));
      setCarryForward(false);
      setStatus('paid');
    } else {
      setAmount(String(familyExpenseTotal));
      setEndMonth(startMonth);
      setCarryForward(true);
      setStatus('paid');
    }
  };
  const applyExpenseCreditPlusContribution = () => {
    if (fixed === null || familyExpenseTotal <= 0) return;
    const combined = Math.round((fixed + familyExpenseTotal) * 100) / 100;
    setAmount(String(combined));
    setEndMonth(startMonth);
    setCarryForward(true);
    setStatus('paid');
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('');
    const values = new FormData(e.currentTarget);
    const chosenStatus = (values.get('status') as Payment['status']) || status;
    const paidOn = String(values.get('paid_on') || today());
    try {
      if (startMonth > endMonth) throw new Error('DATE_RANGE');
      if (isSingleMonth && chosenStatus === 'paid' && carryForward && fixed !== null && numericAmount > fixed) {
        const planned = planCarryForwardPayments(family, group!, data.payments, {
          startMonth,
          totalAmount: numericAmount,
          paidOn,
        });
        for (const op of planned) {
          await save('payments', op.values, op.id);
        }
      } else if (isSingleMonth) {
        if (chosenStatus === 'paid' && overdue) throw new Error('OVERDUE_FIRST');
        const existing = startMonth === month ? payment : data.payments.find(p => p.group_id === group!.id && p.family_id === family.id && p.month === startMonth);
        await save('payments', { group_id: group!.id, family_id: family.id, month: startMonth, amount: numericAmount, status: chosenStatus, paid_on: paidOn }, existing?.id);
      } else {
        if (chosenStatus === 'paid' && overdue) throw new Error('OVERDUE_FIRST');
        await rpc('record_payment_range', {
          p_group: group!.id,
          p_families: [family.id],
          p_start_month: startMonth,
          p_end_month: endMonth,
          p_amount: numericAmount,
          p_paid_on: paidOn,
          p_status: chosenStatus,
        });
      }
      onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <Modal title={t('Record a contribution', 'চাঁদা রেকর্ড করুন')} description={`${family.name} · ${startMonth === endMonth ? monthLabel(startMonth, language) : `${monthLabel(startMonth, language, true)} – ${monthLabel(endMonth, language, true)}`}`} onClose={onClose}>
    <form onSubmit={submit} className="form-stack">
      {overdue && <div className="notice range-overdue-notice">
        <span>{t('Earlier payment due:', 'আগের বকেয়া:')} {monthLabel(overdue, language)}. {t('Clear it first or include it in this range.', 'আগে পরিশোধ করুন অথবা এই পরিসরে যুক্ত করুন।')}</span>
        <Button type="button" variant="secondary" className="compact-button" onClick={() => { setStartMonth(overdue); setStatus('paid'); }}>{t('Start from', 'শুরু করুন')} {monthLabel(overdue, language, true)}</Button>
      </div>}
      {familyExpenses.length > 0 && <div className="expense-offset-box">
        <div className="expense-offset-header">
          <div>
            <strong>{t('Family expenses recorded', 'পরিবারের রেকর্ডকৃত খরচ')} ({familyExpenses.length})</strong>
            <small>{familyExpenses.slice(0, 2).map(e => `${e.purpose} (${money(e.amount, language)} · ${dateLabel(e.occurred_on, language)})`).join(', ')}</small>
          </div>
          <strong>{money(familyExpenseTotal, language)}</strong>
        </div>
        {fixed !== null && <div className="quick-amounts">
          <Button type="button" variant="secondary" onClick={applyExpenseDeduct}>
            {familyExpenseTotal < fixed
              ? `${t('Deduct expense', 'খরচ বাদ দিন')} (${money(fixed - familyExpenseTotal, language)})`
              : `${t('Apply expense across months', 'খরচ মাসগুলোতে সমন্বয়')} (${money(familyExpenseTotal, language)})`}
          </Button>
          <Button type="button" variant="secondary" onClick={applyExpenseCreditPlusContribution}>
            {`${t(`${money(fixed, 'en')} + expense carry-forward`, `${money(fixed, 'bn')} + খরচ পরের মাসে যুক্ত`)} (${money(fixed + familyExpenseTotal, language)})`}
          </Button>
        </div>}
      </div>}
      <div className="form-grid">
        <Field label={t('From month', 'শুরুর মাস')}>
          <input aria-label={t('From month', 'শুরুর মাস')} type="month" min={minMonth.slice(0, 7)} max={maxMonth.slice(0, 7)} value={startMonth.slice(0, 7)} onChange={e => { if (e.target.value) { const next = e.target.value + '-01'; setStartMonth(next); if (next > endMonth) setEndMonth(next); } }} required/>
        </Field>
        <Field label={t('To month (or advance)', 'শেষ মাস (বা অগ্রিম)')}>
          <input aria-label={t('To month', 'শেষ মাস')} type="month" min={startMonth.slice(0, 7)} max={maxMonth.slice(0, 7)} value={endMonth.slice(0, 7)} onChange={e => { if (e.target.value) { const next = e.target.value + '-01'; setEndMonth(next); if (next > startMonth) { setStatus('paid'); setCarryForward(false); } } }} required/>
        </Field>
      </div>
      <div className="quick-amounts" role="group" aria-label={t('Quick month range', 'দ্রুত মাসের পরিসর')}>
        <Button type="button" variant="secondary" onClick={() => setEndMonth(startMonth)}>{t('1 month', '১ মাস')}</Button>
        <Button type="button" variant="secondary" onClick={() => applyPreset(addMonths(startMonth, 2))}>{t('+3 months', '+৩ মাস')}</Button>
        <Button type="button" variant="secondary" onClick={() => applyPreset(addMonths(startMonth, 5))}>{t('+6 months', '+৬ মাস')}</Button>
        <Button type="button" variant="secondary" onClick={() => applyPreset(`${startMonth.slice(0, 4)}-12-01`)}>{t('Up to Dec', 'ডিসেম্বর পর্যন্ত')}</Button>
      </div>
      {(rangeMonths.length > 1 || (!carryForward && hasAdvance)) && <div className="range-summary">
        <div>
          <strong>{rangeMonths.length} {rangeMonths.length === 1 ? t('month', 'মাস') : t('months', 'মাস')}</strong>
          <span> · {monthLabel(startMonth, language, true)}{startMonth !== endMonth ? ` – ${monthLabel(endMonth, language, true)}` : ''}</span>
          {hasAdvance && <span className="advance-pill">{t('Advance payment', 'অগ্রিম পরিশোধ')}</span>}
        </div>
        <strong>{money(totalAmount, language)}</strong>
      </div>}
      <Field label={t('Amount (৳)', 'পরিমাণ (৳)')} hint={rangeMonths.length > 1 ? t('Amount per month for each month in the selected range.', 'নির্বাচিত পরিসরের প্রতি মাসের চাঁদার পরিমাণ।') : hasSurplus ? t('Surpasses monthly contribution — enable carry-forward below to add surplus to following months.', 'মাসিক চাঁদার বেশি — অতিরিক্ত অংশ পরের মাসগুলোতে যুক্ত করতে নিচের অপশনটি চালু রাখুন।') : undefined}>
        <input type="number" min="0.01" max="999999999" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)}/>
      </Field>
      <Slider
        label={t('Slide amount', 'স্লাইড করে পরিমাণ বেছে নিন')}
        min={100}
        max={sliderMax(fixed)}
        step={100}
        value={sliderValue(amount, fixed)}
        onValueChange={v => setAmount(String(v))}
        format={v => money(v, language)}
        marks={sliderMarks(fixed)}
      />
      {fixed !== null && hasSurplus && <div className="carry-forward-box">
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={carryForward}
            onChange={e => {
              setCarryForward(e.target.checked);
              if (e.target.checked) setStatus('paid');
            }}
          />
          <span>{t(`Carry surplus over ${money(fixed, language)} to following months`, `${money(fixed, language)}-এর অতিরিক্ত অংশ পরের মাসগুলোতে যুক্ত করুন`)}</span>
        </label>
        {carryForward && carryPreview.length > 0 && <div className="carry-forward-preview">
          {carryPreview.map(op => <span key={op.values.month} className="carry-pill">
            {monthLabel(op.values.month, language, true)}: <strong>{money(op.values.amount, language)}</strong>
          </span>)}
        </div>}
      </div>}
      <div className="quick-amounts">{[fixed ?? 500, 2000, 5000].filter((v, i, a) => a.indexOf(v) === i).map(v => <Button key={v} type="button" variant="secondary" onClick={() => setAmount(String(v))}>৳{v.toLocaleString()}</Button>)}</div>
      <div className="form-grid">
        <Field label={t('Payment date', 'পরিশোধের তারিখ')}><input name="paid_on" type="date" max={today()} defaultValue={payment?.paid_on || (defaultPaidOn && defaultPaidOn <= today() ? defaultPaidOn : today())} required/></Field>
        <Field label={t('Status', 'অবস্থা')}><select name="status" value={status} onChange={e => { const next = e.target.value as Payment['status']; setStatus(next); if (next === 'paid' && hasSurplus) setCarryForward(true); if (next === 'pending') setCarryForward(false); }}><option value="paid">{t('Paid', 'পরিশোধিত')}</option><option value="pending">{t('Pending', 'বকেয়া')}</option></select></Field>
      </div>
      {error && <ErrorMessage error={error}/>}
      <div className="dialog-actions"><Button type="button" variant="secondary" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button disabled={busy}>{busy ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save contribution', 'চাঁদা সংরক্ষণ')}</Button></div>
    </form>
  </Modal>;
}

export function BulkPaymentForm({ initialMonth, onClose }: { initialMonth: string; onClose: () => void }) {
  const { t, language, group: g, data, rpc } = useStore();
  const group = g!;
  const activeFamilies = data.families.filter(f => f.group_id === group.id && !f.archived_at).sort((a, b) => a.name.localeCompare(b.name));
  const [startMonth, setStartMonth] = useState(monthKey(initialMonth));
  const [endMonth, setEndMonth] = useState(monthKey(initialMonth));
  const [selectedIds, setSelectedIds] = useState<string[]>(() => activeFamilies.map(f => f.id));
  const [amount, setAmount] = useState(String(group.contribution ?? ''));
  const [status, setStatus] = useState<Payment['status']>('paid');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const maxMonth = maxAdvanceMonth();
  const sliderMonths = monthsBetween(group.tracking_start, maxMonth);
  const startIdx = Math.max(0, sliderMonths.indexOf(startMonth));
  const endIdx = Math.max(startIdx, sliderMonths.indexOf(endMonth) === -1 ? startIdx : sliderMonths.indexOf(endMonth));
  const rangeMonths = startMonth <= endMonth ? monthsBetween(startMonth, endMonth) : [];
  const hasAdvance = endMonth > currentMonth();
  const applicableCount = selectedIds.reduce((sum, id) => {
    const f = activeFamilies.find(x => x.id === id);
    if (!f) return sum;
    const fStart = [startMonth, f.start_month, group.tracking_start].sort().at(-1)!;
    return sum + (fStart <= endMonth ? monthsBetween(fStart, endMonth).length : 0);
  }, 0);
  const toggleFamily = (id: string) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const setRange = (from: string, to: string) => {
    const validFrom = from < group.tracking_start ? group.tracking_start : from;
    const validTo = to > maxMonth ? maxMonth : to < validFrom ? validFrom : to;
    setStartMonth(validFrom); setEndMonth(validTo);
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    try {
      if (!selectedIds.length) throw new Error(t('Select at least one family.', 'অন্তত একটি পরিবার নির্বাচন করুন।'));
      await rpc('record_payment_range', {
        p_group: group.id,
        p_families: selectedIds,
        p_start_month: startMonth,
        p_end_month: endMonth,
        p_amount: Number(amount),
        p_paid_on: String(f.get('paid_on') || today()),
        p_status: status,
      });
      onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <Modal rectangular title={t('Record range or advance payments', 'পরিসরে বা অগ্রিম চাঁদা রেকর্ড করুন')} description={t('Update multiple months or advance contributions for one or all families at once.', 'একবারে এক বা একাধিক পরিবারের কয়েক মাসের বা অগ্রিম চাঁদা সংরক্ষণ করুন।')} onClose={onClose}>
    <form onSubmit={submit} className="form-stack bulk-range-form">
      <div className="bulk-range-columns">
        <div className="form-stack bulk-range-col">
          <div className="form-grid">
            <Field label={t('From month', 'শুরুর মাস')}>
              <input aria-label={t('Bulk from month', 'শুরুর মাস')} type="month" min={group.tracking_start.slice(0, 7)} max={maxMonth.slice(0, 7)} value={startMonth.slice(0, 7)} onChange={e => { if (e.target.value) { const next = e.target.value + '-01'; setStartMonth(next); if (next > endMonth) setEndMonth(next); } }} required/>
            </Field>
            <Field label={t('To month (or advance)', 'শেষ মাস (বা অগ্রিম)')}>
              <input aria-label={t('Bulk to month', 'শেষ মাস')} type="month" min={startMonth.slice(0, 7)} max={maxMonth.slice(0, 7)} value={endMonth.slice(0, 7)} onChange={e => e.target.value && setEndMonth(e.target.value + '-01')} required/>
            </Field>
          </div>
          <div className="quick-amounts" role="group" aria-label={t('Range presets', 'পরিসরের প্রিসেট')}>
            <Button type="button" variant="secondary" onClick={() => setRange(`${startMonth.slice(0, 4)}-01-01`, currentMonth())}>{t('Jan – Current', 'জানু – বর্তমান')}</Button>
            <Button type="button" variant="secondary" onClick={() => setRange(`${startMonth.slice(0, 4)}-01-01`, `${startMonth.slice(0, 4)}-12-01`)}>{t('Full year (Jan–Dec)', 'পুরো বছর (জানু–ডিসে)')}</Button>
            <Button type="button" variant="secondary" onClick={() => setRange(startMonth, addMonths(startMonth, 2))}>{t('+3 months', '+৩ মাস')}</Button>
            <Button type="button" variant="secondary" onClick={() => setRange(startMonth, addMonths(startMonth, 5))}>{t('+6 months', '+৬ মাস')}</Button>
          </div>
          {sliderMonths.length > 1 && <Slider<[number, number]>
            label={t('Month range slider', 'মাসের পরিসর স্লাইডার')}
            min={0}
            max={sliderMonths.length - 1}
            step={1}
            value={[startIdx, endIdx]}
            onValueChange={([a, b]) => {
              const from = sliderMonths[a];
              const to = sliderMonths[b];
              if (from && to) { setStartMonth(from); setEndMonth(to); }
            }}
            format={i => sliderMonths[i] ? monthLabel(sliderMonths[i], language, true) : ''}
            thumbLabels={[t('Start month', 'শুরুর মাস'), t('End month', 'শেষ মাস')]}
          />}
          <div className="form-grid">
            <Field label={t('Amount per month (৳)', 'প্রতি মাসের পরিমাণ (৳)')}><input type="number" min="0.01" max="999999999" step="0.01" required value={amount} onChange={e => setAmount(e.target.value)}/></Field>
            <Field label={t('Payment date', 'পরিশোধের তারিখ')}><input name="paid_on" type="date" max={today()} defaultValue={today()} required/></Field>
          </div>
          <Slider
            label={t('Amount slider', 'পরিমাণ স্লাইডার')}
            min={100}
            max={sliderMax(group.contribution)}
            step={100}
            value={sliderValue(amount, group.contribution)}
            onValueChange={v => setAmount(String(v))}
            format={v => money(v, language)}
            marks={sliderMarks(group.contribution)}
          />
          <Field label={t('Status', 'অবস্থা')}><select value={status} onChange={e => setStatus(e.target.value as Payment['status'])}><option value="paid">{t('Paid', 'পরিশোধিত')}</option><option value="pending">{t('Pending', 'বকেয়া')}</option></select></Field>
        </div>
        <div className="form-stack bulk-range-col">
          <div className="field">
            <div className="bulk-families-header">
              <span>{t('Families', 'পরিবারসমূহ')} ({selectedIds.length} / {activeFamilies.length})</span>
              <button type="button" className="text-button" onClick={() => setSelectedIds(selectedIds.length === activeFamilies.length ? [] : activeFamilies.map(f => f.id))}>
                {selectedIds.length === activeFamilies.length ? t('Clear selection', 'সব বাদ দিন') : t('Select all families', 'সব পরিবার নির্বাচন')}
              </button>
            </div>
            <div className="bulk-family-list">
              {activeFamilies.map(f => <label key={f.id} className="checkbox-label bulk-family-item">
                <input type="checkbox" checked={selectedIds.includes(f.id)} onChange={() => toggleFamily(f.id)}/>
                <span>{f.name}</span>
              </label>)}
            </div>
          </div>
          <div className="range-summary">
            <div>
              <strong>{selectedIds.length} {t('families', 'পরিবার')} × {rangeMonths.length} {t('months', 'মাস')}</strong>
              <span> ({applicableCount} {t('entries', 'টি এন্ট্রি')})</span>
              {hasAdvance && <span className="advance-pill">{t('Includes advance', 'অগ্রিমসহ')}</span>}
            </div>
            <strong>{money(applicableCount * (Number(amount) || 0), language)}</strong>
          </div>
        </div>
      </div>
      {error && <ErrorMessage error={error}/>}
      <div className="dialog-actions"><Button type="button" variant="secondary" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button disabled={busy || applicableCount === 0}>{busy ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save range', 'পরিসর সংরক্ষণ')}</Button></div>
    </form>
  </Modal>;
}

export function EntryForm({ kind, entry, familyId, defaultMonth, defaultDate, onClose }: { kind: Entry['kind']; entry?: Entry; familyId?: string; defaultMonth?: string; defaultDate?: string; onClose: () => void }) {
  const { t, language, group, data, save } = useStore();
  // Null when the fund has no fixed amount: families then pay what they choose.
  const fixed = group!.contribution;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState(entry?.id || '');
  const [selectedFamilyId, setSelectedFamilyId] = useState(entry?.family_id ?? familyId ?? '');
  const [purpose, setPurpose] = useState(entry?.purpose ?? '');
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [occurredOn, setOccurredOn] = useState(() => {
    if (entry?.occurred_on) return entry.occurred_on;
    const now = today();
    if (defaultDate && defaultDate <= now) return defaultDate;
    if (defaultMonth && defaultMonth.slice(0, 7) !== now.slice(0, 7) && defaultMonth <= now) return defaultMonth;
    return now;
  });
  const [notes, setNotes] = useState(entry?.notes ?? '');
  const [applyToContribution, setApplyToContribution] = useState(false);
  const [applyMonth, setApplyMonth] = useState(() => monthKey(defaultMonth || entry?.occurred_on || currentMonth()));
  const [applyMode, setApplyMode] = useState<'deduct' | 'credit_plus_payment'>('deduct');

  const unlinkedExpenses = kind === 'expense'
    ? data.entries.filter(e => e.group_id === group!.id && e.kind === 'expense' && !e.family_id && e.id !== entry?.id).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
    : [];
  const familyExpenses = kind === 'expense' && selectedFamilyId
    ? data.entries.filter(e => e.group_id === group!.id && e.kind === 'expense' && e.family_id === selectedFamilyId && e.id !== entry?.id).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on))
    : [];

  const selectExisting = (id: string) => {
    setSelectedEntryId(id);
    if (!id) {
      setPurpose(entry?.purpose ?? '');
      setAmount(entry ? String(entry.amount) : '');
      setOccurredOn(entry?.occurred_on || today());
      setNotes(entry?.notes ?? '');
      return;
    }
    const found = data.entries.find(e => e.id === id);
    if (found) {
      setPurpose(found.purpose);
      setAmount(String(found.amount));
      setOccurredOn(found.occurred_on);
      setNotes(found.notes || '');
      if (!selectedFamilyId && found.family_id) setSelectedFamilyId(found.family_id);
    }
  };

  const selectedFamily = data.families.find(f => f.id === selectedFamilyId && f.group_id === group!.id);
  const numericAmount = Number(amount) || 0;
  const totalForContribution = fixed === null ? 0 : applyMode === 'credit_plus_payment'
    ? Math.round((fixed + numericAmount) * 100) / 100
    : numericAmount < fixed
      ? Math.round((fixed - numericAmount) * 100) / 100
      : numericAmount;

  let plannedPreview: { id?: string; values: Omit<Payment, 'id'> }[] = [];
  if (applyToContribution && selectedFamily && totalForContribution > 0) {
    try {
      plannedPreview = planCarryForwardPayments(selectedFamily, group!, data.payments, {
        startMonth: applyMonth,
        totalAmount: totalForContribution,
        paidOn: occurredOn || today(),
      });
    } catch {
      plannedPreview = [];
    }
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const targetId = selectedEntryId || entry?.id;
      await save('entries', {
        group_id: group!.id,
        kind,
        family_id: kind === 'expense' ? selectedFamilyId || null : null,
        purpose,
        amount: numericAmount,
        occurred_on: occurredOn,
        notes,
      }, targetId);
      if (kind === 'expense' && applyToContribution && selectedFamily && totalForContribution > 0) {
        const planned = planCarryForwardPayments(selectedFamily, group!, data.payments, {
          startMonth: applyMonth,
          totalAmount: totalForContribution,
          paidOn: occurredOn || today(),
        });
        for (const op of planned) {
          await save('payments', op.values, op.id);
        }
      }
      onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return <Modal title={entry || selectedEntryId ? t('Edit transaction', 'লেনদেন সম্পাদনা') : kind === 'expense' ? t('Record or link an expense', 'খরচ রেকর্ড বা যুক্ত করুন') : t('Add money to the fund', 'তহবিলে অর্থ যোগ করুন')} description={t('Every transaction stays visible to your group.', 'প্রতিটি লেনদেন আপনার গ্রুপের সবাই দেখতে পারবেন।')} onClose={onClose}>
    <form className="form-stack" onSubmit={submit}>
      {kind === 'expense' && !entry && (unlinkedExpenses.length > 0 || familyExpenses.length > 0) && <Field label={t('Link or edit existing expense', 'বিদ্যমান খরচ যুক্ত বা সম্পাদনা করুন')}>
        <select aria-label={t('Link or edit existing expense', 'বিদ্যমান খরচ যুক্ত বা সম্পাদনা করুন')} value={selectedEntryId} onChange={e => selectExisting(e.target.value)}>
          <option value="">{t('+ Record a new expense', '+ নতুন খরচ রেকর্ড করুন')}</option>
          {unlinkedExpenses.length > 0 && <optgroup label={t('Unlinked expenses (Shared fund)', 'পরিবারবিহীন যৌথ খরচ')}>
            {unlinkedExpenses.map(e => <option key={e.id} value={e.id}>{e.purpose} · {money(e.amount, language)} ({dateLabel(e.occurred_on, language)})</option>)}
          </optgroup>}
          {familyExpenses.length > 0 && <optgroup label={t('Existing expenses for this family', 'এই পরিবারের বিদ্যমান খরচ')}>
            {familyExpenses.map(e => <option key={e.id} value={e.id}>{e.purpose} · {money(e.amount, language)} ({dateLabel(e.occurred_on, language)})</option>)}
          </optgroup>}
        </select>
      </Field>}
      {kind === 'expense' && <Field label={t('On behalf of', 'যার পক্ষ থেকে')}>
        <select name="family_id" value={selectedFamilyId} onChange={e => setSelectedFamilyId(e.target.value)}>
          <option value="">{t('Shared fund', 'যৌথ তহবিল')}</option>
          {data.families.filter(f => f.group_id === group!.id).map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </Field>}
      <Field label={t('Purpose', 'উদ্দেশ্য')}>
        <input name="purpose" value={purpose} onChange={e => setPurpose(e.target.value)} maxLength={160} required placeholder={t('What is this for?', 'কিসের জন্য?')}/>
      </Field>
      <div className="form-grid">
        <Field label={t('Amount (৳)', 'পরিমাণ (৳)')}>
          <input name="amount" type="number" step="0.01" min="0.01" max="999999999" value={amount} onChange={e => setAmount(e.target.value)} required/>
        </Field>
        <Field label={t('Date', 'তারিখ')}>
          <input name="date" type="date" max={today()} value={occurredOn} onChange={e => setOccurredOn(e.target.value)} required/>
        </Field>
      </div>
      {fixed !== null && kind === 'expense' && selectedFamily && <div className="carry-forward-box">
        <label className="checkbox-label">
          <input type="checkbox" checked={applyToContribution} onChange={e => setApplyToContribution(e.target.checked)}/>
          <span>{t(`Adjust family contributions with this expense (carry > ${money(fixed, 'en')} to following months)`, `এই খরচ পরিবারের চাঁদার সাথে সমন্বয় করুন (${money(fixed, 'bn')}-এর বেশি হলে পরের মাসগুলোতে যুক্ত হবে)`)}</span>
        </label>
        {applyToContribution && <>
          <div className="form-grid">
            <Field label={t('Starting contribution month', 'চাঁদার শুরুর মাস')}>
              <input aria-label={t('Starting contribution month', 'চাঁদার শুরুর মাস')} type="month" min={group!.tracking_start.slice(0, 7)} max={maxAdvanceMonth().slice(0, 7)} value={applyMonth.slice(0, 7)} onChange={e => e.target.value && setApplyMonth(e.target.value + '-01')}/>
            </Field>
            <Field label={t('Adjustment mode', 'সমন্বয়ের ধরন')}>
              <select aria-label={t('Adjustment mode', 'সমন্বয়ের ধরন')} value={applyMode} onChange={e => setApplyMode(e.target.value as 'deduct' | 'credit_plus_payment')}>
                <option value="deduct">{numericAmount < fixed ? t(`Paid ${money(fixed, 'en')} − expense`, `পরিশোধ ${money(fixed, 'bn')} − খরচ`) : t('Apply expense across months', 'খরচ মাসগুলোতে সমন্বয়')}</option>
                <option value="credit_plus_payment">{t(`Paid ${money(fixed, 'en')} + expense credit (carry forward)`, `${money(fixed, 'bn')} + খরচ পরের মাসে যুক্ত`)}</option>
              </select>
            </Field>
          </div>
          {plannedPreview.length > 0 && <div className="carry-forward-preview">
            {plannedPreview.map(op => <span key={op.values.month} className="carry-pill">
              {monthLabel(op.values.month, language, true)}: <strong>{money(op.values.amount, language)}</strong>
            </span>)}
          </div>}
        </>}
      </div>}
      <Field label={t('Note (optional)', 'নোট (ঐচ্ছিক)')}>
        <textarea name="notes" maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} rows={3}/>
      </Field>
      {error && <ErrorMessage error={error}/>}
      <div className="dialog-actions"><Button type="button" variant="secondary" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button disabled={busy}>{busy ? t('Saving…', 'সংরক্ষণ হচ্ছে…') : t('Save transaction', 'লেনদেন সংরক্ষণ')}</Button></div>
    </form>
  </Modal>;
}

export function FamilyForm({ family, onClose }: { family?: Family; onClose: () => void }) {
  const { t, group, save } = useStore(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); try { await save('families', { group_id: group!.id, name: String(f.get('name')).trim(), ...(!family ? { start_month: f.get('start') + '-01', archived_at: null } : {}) }, family?.id); onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <Modal title={family ? t('Rename family', 'পরিবারের নাম পরিবর্তন') : t('Add a family', 'পরিবার যোগ করুন')} onClose={onClose}><form className="form-stack" onSubmit={submit}><Field label={t('Family name', 'পরিবারের নাম')}><input name="name" maxLength={100} required defaultValue={family?.name}/></Field>{!family && <Field label={t('Contributions start from', 'চাঁদা শুরুর মাস')} hint={t('No payments will be due before this month.', 'এই মাসের আগে কোনো চাঁদা বকেয়া হবে না।')}><input name="start" type="month" min={group!.tracking_start.slice(0, 7)} defaultValue={currentMonth().slice(0, 7)} required/></Field>}{error && <ErrorMessage error={error}/>}<div className="dialog-actions"><Button variant="secondary" type="button" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button disabled={busy}>{t('Save family', 'পরিবার সংরক্ষণ')}</Button></div></form></Modal>;
}

export function AssetForm({ kind, onClose }: { kind: Asset['kind']; onClose: () => void }) {
  const { t, group, upload, save } = useStore(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [mode, setMode] = useState('file');
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); try { if (mode === 'link') { const url = String(f.get('url')); if (!safeUrl(url)) throw new Error('Use an https:// link.'); await save('assets', { group_id: group!.id, kind, title: f.get('title'), url, path: null }); } else { const files = f.getAll('file') as File[]; for (const file of files) await upload(file, kind, files.length === 1 ? String(f.get('title')) : `${f.get('title')} · ${file.name}`); } onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <Modal title={kind === 'gallery' ? t('Add family photos', 'পারিবারিক ছবি যোগ করুন') : t('Share a document', 'নথি শেয়ার করুন')} description={t('Only members of this group can access uploaded files.', 'শুধু এই গ্রুপের সদস্যরা আপলোড করা ফাইল দেখতে পারবেন।')} onClose={onClose}><form className="form-stack" onSubmit={submit}><Field label={t('Title', 'শিরোনাম')}><input name="title" maxLength={150} required/></Field>{kind === 'document' && <Field label={t('Source', 'উৎস')}><select value={mode} onChange={e => setMode(e.target.value)}><option value="file">{t('Upload a file', 'ফাইল আপলোড')}</option><option value="link">{t('External link', 'বাহ্যিক লিংক')}</option></select></Field>}{mode === 'file' ? <Field label={t('Select files', 'ফাইল নির্বাচন')} hint={t('Up to 10 MB per file. PDF, PNG, JPG, DOC and DOCX. Photos: PNG or JPG.', 'প্রতি ফাইল সর্বোচ্চ ১০ মেগাবাইট। PDF, PNG, JPG, DOC ও DOCX। ছবি: PNG বা JPG।')}><input name="file" type="file" multiple={kind === 'gallery'} accept={kind === 'gallery' ? '.png,.jpg,.jpeg' : '.pdf,.png,.jpg,.jpeg,.doc,.docx'} required/></Field> : <Field label={t('HTTPS link', 'HTTPS লিংক')}><input type="url" name="url" placeholder="https://" required/></Field>}{error && <ErrorMessage error={error}/>}<div className="dialog-actions"><Button type="button" variant="secondary" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button disabled={busy}>{busy ? t('Uploading…', 'আপলোড হচ্ছে…') : t('Share with group', 'গ্রুপে শেয়ার করুন')}</Button></div></form></Modal>;
}

export function Confirm({ title, description, onConfirm, onClose }: { title: string; description: string; onConfirm: () => Promise<void>; onClose: () => void }) {
  const { t } = useStore(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); return <Modal title={title} description={description} onClose={onClose}>{error && <ErrorMessage error={error}/>}<div className="dialog-actions"><Button variant="secondary" onClick={onClose}>{t('Cancel', 'বাতিল')}</Button><Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{busy ? t('Working…', 'কাজ চলছে…') : t('Confirm', 'নিশ্চিত করুন')}</Button></div></Modal>;
}
