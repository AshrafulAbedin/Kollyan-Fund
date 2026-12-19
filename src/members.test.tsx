// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider, useStore } from './lib/store';
import { createDemo, DEMO_USER } from './lib/demo';
import { fetchMembers } from './lib/api';
import { Settings } from './pages/Groups';

const data = createDemo();
data.memberships.push({ id: 'm2', group_id: 'demo-group', user_id: 'user-two', family_id: null, role: 'member' }, { id: 'm3', group_id: 'demo-group', user_id: 'user-three', family_id: null, role: 'member' });
data.requests = [{ id: 'r1', group_id: 'demo-group', user_id: 'user-four', family_id: 'family-1', display_name: 'Typed name', status: 'pending', created_at: '2026-12-01' }];
vi.mock('./lib/api', async original => ({
  ...await original<typeof import('./lib/api')>(), live: true,
  initializeAuth: async () => ({ id: DEMO_USER, email: 'host@example.com' }),
  fundRequest: async (_: string, { table, field, value }: { table: string; field?: string; value?: string }) =>
    (data[(table === 'join_requests' ? 'requests' : table) as keyof typeof data] as unknown as Record<string, string>[]).filter(row => !field || row[field] === value),
  fetchMembers: vi.fn(),
}));

function Screen() { const { group } = useStore(); return group ? <Settings/> : null; }
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}><StoreProvider><Screen/></StoreProvider></QueryClientProvider>);
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(cleanup);

it('shows who each member is, and names the person before removing them or making them host', async () => {
  vi.mocked(fetchMembers).mockResolvedValue([
    { id: DEMO_USER, name: 'Host Person', email: 'host@example.com' }, { id: 'user-two', name: 'Second Person', email: 'second@example.com' },
    { id: 'user-three', name: '', email: 'third@example.com' }, { id: 'user-four', name: 'Asking', email: 'asking@example.com' },
  ]);
  show();
  expect(await screen.findByText('Second Person')).toBeTruthy();
  expect(screen.getByText('second@example.com')).toBeTruthy();
  expect(screen.getByText('third')).toBeTruthy(); // No name on the Google account: the first part of the email.
  expect(screen.getByText('(You)')).toBeTruthy();
  expect(screen.getByText(/asking@example\.com/)).toBeTruthy();
  expect(screen.getByLabelText('Member role: Second Person')).toBeTruthy();
  fireEvent.click(screen.getAllByRole('button', { name: 'Make host' })[0]);
  expect(await screen.findByText('Make Second Person the host?')).toBeTruthy();
  expect(screen.getByRole('dialog').textContent).toContain('second@example.com');
});

it('still lists members, with a way to retry, when the names cannot be loaded', async () => {
  vi.mocked(fetchMembers).mockRejectedValue(new Error('SERVER_ERROR'));
  show();
  expect(await screen.findByText('Member 2')).toBeTruthy();
  expect(await screen.findByRole('alert')).toBeTruthy();
});
