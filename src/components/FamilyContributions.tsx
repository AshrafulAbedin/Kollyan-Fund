import { useMemo, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, CalendarRange, Edit3, Trash2 } from 'lucide-react';
import { useStore } from '../lib/store';
import { currentMonth, dateLabel, money, monthKey, monthLabel, today, validatePayment } from '../lib/domain';
import type { Entry, Family, Payment } from '../lib/domain';
import { Button, Empty, ErrorMessage, Status } from './ui';
import { BulkPaymentForm, Confirm, EntryForm, PaymentForm } from './forms';
import { CalendarCard } from './CalendarCard';
import type { DayMarkers } from './CalendarCard';
import { usePageReveal } from './PageReveal';

export function FamilyContributions({ month: controlledMonth, onMonthChange }: { month?: string; onMonthChange?: (month: string) => void } = {}) {
  const { data, group: g, isAdmin, save, rpc, t, language } = useStore();
  const group = g!;
  const { replay } = usePageReveal();
  const tableRef = useRef<HTMLDivElement>(null);
  const [internalMonth, setInternalMonth] = useState(() => currentMonth());
  const month = controlledMonth ?? internalMonth;
  const [selectedDate, setSelectedDate] = useState(() => today());
  const initialCalendarDate = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return new Date(y, m - 1, d);
  }, []);

  const handleDateSelect = (_date: Date, iso: string) => {
    setSelectedDate(iso);
    const nextMonth = monthKey(iso);
    if (nextMonth !== month) {
      setInternalMonth(nextMonth);
      onMonthChange?.(nextMonth);
      setError('');
      requestAnimationFrame(() => replay(tableRef.current, 'top-left'));
    }
  };

  const [record, setRecord] = useState<{ family: Family; payment?: Payment; defaultStatus?: Payment['status'] } | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [expenseFamily, setExpenseFamily] = useState<Family | null>(null);
  const [expenseEdit, setExpenseEdit] = useState<Entry | null>(null);
  const [deletion, setDeletion] = useState<Family | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const groupPayments = data.payments.filter(p => p.group_id === group.id);
  const groupEntries = data.entries.filter(e => e.group_id === group.id);
  const families = data.families.filter(f => f.group_id === group.id && f.start_month <= month && group.tracking_start <= month && (!f.archived_at || f.archived_at.slice(0, 7) >= month.slice(0, 7))).sort((a, b) => a.name.localeCompare(b.name));

  const calendarMarkers = useMemo<DayMarkers>(() => {
    const map: DayMarkers = {};
    for (const p of groupPayments) {
      if (p.status !== 'paid' || !p.paid_on) continue;
      map[p.paid_on] = map[p.paid_on] || { payments: 0, expenses: 0 };
      map[p.paid_on].payments += 1;
    }
    for (const e of groupEntries) {
      if (e.kind !== 'expense' || !e.occurred_on) continue;
      map[e.occurred_on] = map[e.occurred_on] || { payments: 0, expenses: 0 };
      map[e.occurred_on].expenses += 1;
    }
    return map;
  }, [groupPayments, groupEntries]);

  const dayPayments = groupPayments.filter(p => p.status === 'paid' && p.paid_on === selectedDate);
  const dayExpenses = groupEntries.filter(e => e.kind === 'expense' && e.occurred_on === selectedDate);
  const effectiveDate = selectedDate <= today() ? selectedDate : today();

  const toggle = async (f: Family, p?: Payment) => {
    // Without a fixed amount there is nothing to assume, so ask what the family paid.
    if (!p && group.contribution === null) { setRecord({ family: f, defaultStatus: 'paid' }); return; }
    setBusy(true); setError('');
    try {
      const values = { group_id: group.id, family_id: f.id, month, amount: Number(p?.amount ?? group.contribution), status: p?.status === 'paid' ? 'pending' as const : 'paid' as const, paid_on: p?.status === 'paid' ? p.paid_on : effectiveDate };
      validatePayment(f, group, data.payments, values);
      await save('payments', values, p?.id);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return <section className="panel contributions-panel">
    <div className="panel-heading">
      <div>
        <h2>{t('Family contributions & calendar', 'পরিবারের চাঁদা ও ক্যালেন্ডার')}</h2>
        <p>{t('Use the calendar to switch months, inspect daily activity, or record contributions and expenses.', 'ক্যালেন্ডার দিয়ে মাস বদলান, দিনের লেনদেন দেখুন অথবা চাঁদা ও খরচ রেকর্ড করুন।')}</p>
      </div>
      <div className="contributions-controls">
        <span className="soft-badge" aria-label={t('Active contribution month', 'নির্বাচিত চাঁদার মাস')}>{monthLabel(month, language)}</span>
        {isAdmin && <Button variant="secondary" onClick={() => setBulkOpen(true)}><CalendarRange size={16}/>{t('Range / Advance', 'পরিসর / অগ্রিম')}</Button>}
      </div>
    </div>
    {error && <ErrorMessage error={error}/>}
    <div className="contributions-calendar-layout">
      <div className="contributions-calendar-col">
        <CalendarCard defaultDate={initialCalendarDate} markers={calendarMarkers} onChange={handleDateSelect}/>
        <div className="calendar-day-strip">
          <div className="calendar-day-strip-head">
            <strong>{dateLabel(selectedDate, language)}</strong>
            <span>{dayPayments.length + dayExpenses.length === 0
              ? t('No activity', 'কোনো লেনদেন নেই')
              : `${dayPayments.length} ${t('paid', 'চাঁদা')} · ${dayExpenses.length} ${t('exp.', 'খরচ')}`}</span>
          </div>
          {(dayPayments.length > 0 || dayExpenses.length > 0) && <div className="calendar-day-events">
            {dayPayments.map(p => {
              const fam = data.families.find(x => x.id === p.family_id);
              return <div className="calendar-event-row" key={p.id}>
                <span className="activity-icon"><ArrowDownLeft size={14}/></span>
                <div className="activity-copy">
                  <strong>{fam?.name || t('Contribution', 'চাঁদা')}</strong>
                  <small>{monthLabel(p.month, language, true)}</small>
                </div>
                <strong className="amount-positive">+{money(p.amount, language)}</strong>
              </div>;
            })}
            {dayExpenses.map(e => {
              const fam = data.families.find(x => x.id === e.family_id);
              return <div className="calendar-event-row" key={e.id}>
                <span className="activity-icon expense-icon"><ArrowUpRight size={14}/></span>
                <div className="activity-copy">
                  <strong>{e.purpose}</strong>
                  <small>{fam?.name || t('Shared fund', 'যৌথ তহবিল')}</small>
                </div>
                <strong className="amount-negative">−{money(e.amount, language)}</strong>
                {isAdmin && <button className="icon-button" aria-label={`${t('Edit day expense', 'দিনের খরচ সম্পাদনা')} ${e.purpose}`} onClick={() => setExpenseEdit(e)}><Edit3 size={14}/></button>}
              </div>;
            })}
          </div>}
          <div className="calendar-legend">
            <span><i style={{ background: 'var(--primary-text)' }}/>{t('Contribution', 'চাঁদা')}</span>
            <span><i style={{ background: 'var(--danger)' }}/>{t('Expense', 'খরচ')}</span>
          </div>
        </div>
      </div>

      <div className="contributions-table-col" ref={tableRef}>
        {families.length ? <div className="table-wrap"><table><thead><tr><th>{t('Family', 'পরিবার')}</th><th>{t('Amount', 'পরিমাণ')}</th><th>{t('Status', 'অবস্থা')}</th>{isAdmin && <th>{t('Actions', 'কাজ')}</th>}</tr></thead><tbody>{families.map(f => {
          const p = groupPayments.find(p => p.family_id === f.id && p.month === month);
          const familyExpenseTotal = groupEntries.filter(e => e.kind === 'expense' && e.family_id === f.id && e.occurred_on.slice(0, 7) === month.slice(0, 7)).reduce((sum, e) => sum + Number(e.amount), 0);
          return <tr key={f.id} className={f.archived_at ? 'archived-family-row' : undefined}>
            <td className="family-identity">
              <span className="family-monogram" aria-hidden="true">{f.name.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]).join('')}</span>
              <div>
                <strong>{f.name}</strong>
                {month > currentMonth() && p?.status === 'paid' && <span className="advance-pill">{t('Advance', 'অগ্রিম')}</span>}
                {f.archived_at && <small className="archived-family-label">{t('Archived family', 'সংরক্ষিত পরিবার')} · {dateLabel(f.archived_at, language)}</small>}
                {familyExpenseTotal > 0 && <small className="family-expense-note">{t('Expenses:', 'খরচ:')} {money(familyExpenseTotal, language)}</small>}
              </div>
            </td>
            <td className="amount" data-label={t('Contribution', 'চাঁদা')}>{p ? money(p.amount, language) : group.contribution === null ? <span className="muted">{t('Any amount', 'যেকোনো পরিমাণ')}</span> : money(group.contribution, language)}</td>
            <td className="payment-status-cell">{isAdmin ? <Button className="payment-toggle" variant="secondary" disabled={busy} aria-label={`${f.name}: ${p?.status === 'paid' ? 'Mark pending' : 'Mark as done'}`} aria-pressed={p?.status === 'paid'} onClick={() => void toggle(f, p)}>{p?.status === 'paid' ? t('Done', 'পরিশোধিত') : t('Pending', 'বকেয়া')}</Button> : <Status paid={p?.status === 'paid'}/>}</td>
            {isAdmin && <td className="family-actions"><div className="button-group"><button className="icon-button" aria-label={`${t('Edit contribution for', 'চাঁদা সম্পাদনা')} ${f.name}`} onClick={() => setRecord({ family: f, payment: p })}><Edit3 size={16}/></button><Button variant="secondary" onClick={() => setExpenseFamily(f)}>{t('Expense', 'খরচ')}</Button><button className="icon-button delete-family-button" aria-label={`${t('Delete family', 'পরিবার মুছুন')} ${f.name}`} onClick={() => setDeletion(f)}><Trash2 size={18}/></button></div></td>}
          </tr>;
        })}</tbody></table></div> : <Empty title={t('No contributions due for this month', 'এই মাসে কোনো চাঁদা প্রযোজ্য নয়')} text={t('Choose another month on the calendar or add families with an earlier start date.', 'ক্যালেন্ডারে অন্য মাস বেছে নিন অথবা আগের শুরুর তারিখসহ পরিবার যোগ করুন।')}/>}
      </div>
    </div>
    {deletion && <Confirm title={t('Permanently delete family?', 'পরিবার স্থায়ীভাবে মুছবেন?')} description={`${deletion.name}: ${t('This permanently deletes this family, all its contributions, linked expenses and join requests. The fund balance and reports will change. This cannot be undone. Reassign any members first.', 'পরিবার, এর সব চাঁদা, সংশ্লিষ্ট খরচ ও যোগদানের আবেদন স্থায়ীভাবে মুছে যাবে। তহবিলের স্থিতি ও প্রতিবেদন পরিবর্তিত হবে। এটি ফেরানো যাবে না। আগে সংশ্লিষ্ট সদস্যদের অন্য পরিবারে স্থানান্তর করুন।')}`} onConfirm={async () => { await rpc('delete_family', { p_family: deletion.id }); }} onClose={() => setDeletion(null)}/>}
    {record && <PaymentForm {...record} month={month} defaultPaidOn={effectiveDate} onClose={() => setRecord(null)}/>}
    {bulkOpen && <BulkPaymentForm initialMonth={month} onClose={() => setBulkOpen(false)}/>}
    {expenseFamily && <EntryForm kind="expense" familyId={expenseFamily.id} defaultMonth={month} defaultDate={effectiveDate} onClose={() => setExpenseFamily(null)}/>}
    {expenseEdit && <EntryForm kind="expense" entry={expenseEdit} defaultMonth={month} onClose={() => setExpenseEdit(null)}/>}
  </section>;
}
