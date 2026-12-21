// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider, useStore } from './lib/store';
import { readFund, resetFund, sampleFund } from './test/fakeFund';
import { currentMonth } from './lib/domain';
import { Dashboard } from './pages/Dashboard';
import { Settings } from './pages/Groups';
vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), ...(await import('./test/fakeFund')).fakeApi }));

function Screens() {
  const { group } = useStore(); const [settings, setSettings] = useState(false);
  if (!group) return null;
  return <><button onClick={() => setSettings(true)}>Show settings</button>{settings ? <Settings/> : <Dashboard navigate={() => {}}/>}</>;
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  const data = sampleFund(); const current = currentMonth();
  Object.assign(data.groups[0], { contribution: null, monthly_target: null, tracking_start: current });
  data.families = [{ ...data.families[0], start_month: current }]; data.payments = []; data.entries = []; data.memberships[0].family_id = null;
  resetFund(data); localStorage.setItem('kollyan-group', data.groups[0].id);
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><StoreProvider><Screens/></StoreProvider></QueryClientProvider>);
});
afterEach(cleanup);

it('shows no goal and asks what a family paid when the fund has no fixed amounts', async () => {
  expect(await screen.findByText('No fixed monthly target')).toBeTruthy();
  expect(screen.queryByRole('progressbar', { name: 'Monthly target progress' })).toBeNull();
  expect(screen.getByText('Any amount')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /: Mark as done/ }));
  const amount = screen.getByLabelText('Amount (৳)') as HTMLInputElement;
  expect(amount.value).toBe('');
  expect((screen.getByLabelText('Status') as HTMLSelectElement).value).toBe('paid');
  fireEvent.change(amount, { target: { value: '750' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save contribution' }));
  await waitFor(() => expect(readFund().payments).toMatchObject([{ amount: 750, status: 'paid' }]));
});

it('sets and removes the monthly target in Fund settings without touching the contribution', async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Show settings' }));
  const toggle = screen.getByLabelText('Set a monthly target') as HTMLInputElement;
  expect(toggle.checked).toBe(false);
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText(/Monthly group target/), { target: { value: '9000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
  await waitFor(() => expect(readFund().groups[0]).toMatchObject({ contribution: null, monthly_target: 9000 }));
  fireEvent.click(screen.getByLabelText('Set a monthly target'));
  await waitFor(() => expect((screen.getByRole('button', { name: 'Save settings' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Save settings' }));
  await waitFor(() => expect(readFund().groups[0].monthly_target).toBeNull());
});
