// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider, useStore } from './lib/store';
import { readFund, resetFund, sampleFund } from './test/fakeFund';
import { balance, currentMonth, monthLabel } from './lib/domain';
import { Dashboard } from './pages/Dashboard';
import { Transactions } from './pages/FundPages';
vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), ...(await import('./test/fakeFund')).fakeApi }));
function Screens() {
  const [page, setPage] = useState('dashboard');
  const { group, rpc } = useStore();
  if (!group) return null;
  return <><button onClick={() => void rpc('archive_family', { p_family: 'family-1' })}>Archive test family</button><button onClick={() => setPage('dashboard')}>Show dashboard</button><button onClick={() => setPage('expenses')}>Show expenses</button>{page === 'dashboard' ? <Dashboard navigate={setPage}/> : <Transactions/>}</>;
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  const data = sampleFund();
  const current = currentMonth();
  data.groups[0].tracking_start = current; data.families = [{ ...data.families[0], start_month: current }]; data.payments = []; data.entries = []; data.memberships[0].family_id = null;
  resetFund(data); localStorage.setItem('kollyan-group', data.groups[0].id);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(<QueryClientProvider client={client}><StoreProvider><Screens/></StoreProvider></QueryClientProvider>);
});
afterEach(cleanup);
it('defaults to the present month, edits a pending amount and toggles done and pending', async () => {
  const toggle = await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' });
  expect(screen.getByLabelText('Active contribution month').textContent).toBe(monthLabel(readFund().groups[0].tracking_start));
  expect(toggle.textContent).toBe('Pending');
  fireEvent.click(screen.getByRole('button', { name: 'Edit contribution for Abdul Karim Family' }));
  fireEvent.change(screen.getByLabelText('Amount (৳)'), { target: { value: '1250' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save contribution' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(readFund().payments[0]).toMatchObject({ status: 'pending', amount: 1250 });
  fireEvent.click(screen.getByRole('button', { name: 'Abdul Karim Family: Mark as done' }));
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark pending' });
  expect(readFund().payments[0].status).toBe('paid');
  fireEvent.click(screen.getByRole('button', { name: 'Abdul Karim Family: Mark pending' }));
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' });
  expect(readFund().payments).toHaveLength(1);
  expect(readFund().payments[0].status).toBe('pending');
});
it('shares family expense edits in both directions and preserves them on reload', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Expense' }));
  expect((screen.getByLabelText('On behalf of') as HTMLSelectElement).value).toBe('family-1');
  fireEvent.change(screen.getByLabelText('Purpose'), { target: { value: 'Family transport' } });
  fireEvent.change(screen.getByLabelText('Amount (৳)'), { target: { value: '200' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Show expenses' }));
  expect(await screen.findByText('Family transport')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add money' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Edit transaction' }));
  fireEvent.change(screen.getByLabelText('Amount (৳)'), { target: { value: '350' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Show dashboard' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit expense Family transport' }));
  expect((screen.getByLabelText('Amount (৳)') as HTMLInputElement).value).toBe('350');
  fireEvent.change(screen.getByLabelText('Amount (৳)'), { target: { value: '400' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Show expenses' }));
  expect(await screen.findByText('−৳400')).toBeTruthy();
  expect(readFund().entries).toHaveLength(1);
  expect(readFund().entries[0]).toMatchObject({ family_id: 'family-1', amount: 400 });
});

it('links an existing unlinked expense to a family and carries surplus over ৳1,000 to following months', async () => {
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' });
  fireEvent.click(screen.getByRole('button', { name: 'Show expenses' }));
  fireEvent.click(screen.getByRole('button', { name: 'Record expense' }));
  fireEvent.change(screen.getByLabelText('Purpose'), { target: { value: 'July repair' } });
  fireEvent.change(screen.getByLabelText('Amount (৳)'), { target: { value: '400' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(readFund().entries[0].family_id).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Show dashboard' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Expense' }));
  const existingSelect = screen.getByLabelText('Link or edit existing expense') as HTMLSelectElement;
  fireEvent.change(existingSelect, { target: { value: readFund().entries[0].id } });
  fireEvent.click(screen.getByRole('button', { name: 'Save transaction' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(readFund().entries[0].family_id).toBe('family-1');
  // The expense occurred in the current month, so it shows under the current month's row.
  expect(screen.getByText(/Expenses:/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Edit contribution for Abdul Karim Family' }));
  fireEvent.click(screen.getByRole('button', { name: /৳1,000 \+ expense carry-forward/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save contribution' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  const paid = readFund().payments.filter(p => p.status === 'paid').sort((a, b) => a.month.localeCompare(b.month));
  expect(paid).toHaveLength(2);
  expect(paid[0].amount).toBe(1000);
  expect(paid[1].amount).toBe(400);
});

it('marks archived family history as faded while preserving the paid record and balance', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' }));
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark pending' });
  const before = readFund();
  fireEvent.click(screen.getByRole('button', { name: 'Archive test family' }));
  const label = await screen.findByText(/Archived family/);
  expect(label.closest('tr')?.classList.contains('archived-family-row')).toBe(true);
  expect(screen.getByRole('button', { name: 'Abdul Karim Family: Mark pending' }).textContent).toBe('Done');
  const after = readFund();
  expect(after.payments).toEqual(before.payments);
  expect(balance(after.groups[0], after.payments, after.entries)).toBe(balance(before.groups[0], before.payments, before.entries));
});

it('confirms permanent family deletion before removing financial history', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' }));
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark pending' });
  fireEvent.click(screen.getByRole('button', { name: 'Delete family Abdul Karim Family' }));
  expect(readFund().payments).toHaveLength(1);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
  expect(readFund().families).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Delete family Abdul Karim Family' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(readFund().families).toHaveLength(0));
  expect(readFund().payments).toHaveLength(0);
  expect(await screen.findByText('No contributions due for this month')).toBeTruthy();
});

it('records a multi-month advance payment range in one submission', async () => {
  await screen.findByRole('button', { name: 'Abdul Karim Family: Mark as done' });
  expect(document.querySelector('.balance-card')?.getAttribute('data-ascii')).toBe('surface');
  expect(document.querySelector('.balance-number')?.hasAttribute('data-ascii-digits')).toBe(true);
  expect(document.querySelector('.progress-track')?.getAttribute('data-ascii')).toBe('fade');
  fireEvent.click(screen.getByRole('button', { name: 'Range / Advance' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '+3 months' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Save range' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(readFund().payments.filter(p => p.status === 'paid')).toHaveLength(3);
});
