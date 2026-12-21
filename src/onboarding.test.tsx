// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider } from './lib/store';
import { readFund, resetFund, sampleFund, TEST_GROUP, TEST_USER } from './test/fakeFund';
import { readInvite, tourKey } from './components/Onboarding';
import { describeError } from './components/ErrorState';
import App from './App';

vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), ...(await import('./test/fakeFund')).fakeApi }));
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><StoreProvider><App/></StoreProvider></QueryClientProvider>);
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); resetFund();
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  window.scrollTo = vi.fn();
  // jsdom has no layout: give every element a box so the tour can spotlight it.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ x: 20, y: 200, left: 20, top: 200, right: 220, bottom: 246, width: 200, height: 46, toJSON: () => ({}) } as DOMRect);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('readInvite', () => {
  it('formats codes and pulls them out of invite links', () => {
    expect(readInvite('abcd2345')).toEqual({ code: 'ABCD-2345', length: 8, fromLink: false, valid: true });
    expect(readInvite('ABCD')).toMatchObject({ code: 'ABCD', length: 4, valid: false });
    expect(readInvite('https://example.com/?invite=WXYZ-6789&x=1')).toEqual({ code: 'WXYZ-6789', length: 8, fromLink: true, valid: true });
    expect(readInvite('0123456789abcdef0123456789abcdef')).toMatchObject({ length: 32, valid: true });
    // Wrong shapes never reach the server: too long, or containing look-alike characters.
    expect(readInvite('WERRFWERWERFG')).toMatchObject({ length: 13, valid: false });
    expect(readInvite('ABCD1234')).toMatchObject({ length: 8, valid: false });
  });
});

describe('describeError', () => {
  it('explains known codes, even inside longer server messages', () => {
    expect(describeError('INVITE_INVALID; raise-exception')).toMatchObject({ kind: 'invite', known: true, title: ['That code didn’t work', expect.any(String)] });
    expect(describeError('ADMIN_ONLY')).toMatchObject({ kind: 'permission', known: true });
    expect(describeError('LOCATION_DENIED')).toMatchObject({ kind: 'device', known: true });
  });
  it('sorts raw browser and auth errors into plain-language kinds', () => {
    expect(describeError('TypeError: Failed to fetch')).toMatchObject({ kind: 'offline', known: false });
    expect(describeError('Invalid or expired refresh token')).toMatchObject({ kind: 'session' });
    expect(describeError("field 'kollyan_api' not found in type: 'mutation_root'")).toMatchObject({ kind: 'setup' });
    expect(describeError('boom')).toMatchObject({ kind: 'unknown', known: false });
  });
});

describe('first run', () => {
  const invitation = { id: 'i1', group_id: TEST_GROUP, code: 'ABCD2345', expires_at: '2999-01-01T00:00:00.000Z', revoked_at: null };
  beforeEach(() => {
    const data = sampleFund(); data.memberships = []; data.invitations = [invitation];
    resetFund(data, { publicGroups: [{ id: 'p1', name: 'Mirpur Residents', description: '', category: 'Residential' }, { id: 'p2', name: 'Uttara Sports Club', description: '', category: 'Sports' }] });
  });

  it('hides the workspace until the user creates a community, then runs the interactive tour', async () => {
    mount();
    await screen.findByRole('heading', { name: 'Let’s find your community' });
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).toBeNull();
    expect(screen.queryByText('Choose a group')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create community' }));
    fireEvent.change(await screen.findByLabelText('Community name'), { target: { value: 'Green Valley' } });
    expect(screen.getByLabelText('Live preview').textContent).toContain('GV');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Residential' }));
    fireEvent.click(await screen.findByRole('radio', { name: /Public/ }));
    fireEvent.click(screen.getByRole('button', { name: /Create my community/ }));

    await screen.findByRole('dialog', { name: 'You’re in Green Valley!' });
    expect(readFund().groups.find(g => g.name === 'Green Valley')).toMatchObject({ category: 'Residential', is_public: true, contribution: null, monthly_target: null });
    expect(screen.getByRole('navigation', { name: 'Main navigation' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Show me around/ }));
    await screen.findByRole('dialog', { name: 'Your community' });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    // Action steps wait for a click on the real control.
    await screen.findByRole('dialog', { name: 'Dashboard' });
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(document.querySelector('[data-tour="nav-transactions"]')!); // Not the highlighted item: nothing happens.
    fireEvent.click(document.querySelector('[data-tour="nav-dashboard"]')!);
    await screen.findByRole('dialog', { name: 'Expense' });
    fireEvent.click(document.querySelector('[data-tour="nav-transactions"]')!);
    await screen.findByRole('heading', { level: 1, name: 'Expense' });
    await screen.findByRole('dialog', { name: 'Our families' });

    fireEvent.click(screen.getByRole('button', { name: /Skip tour/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(localStorage.getItem(tourKey(TEST_USER))).toBe('done');
  }, 20_000);

  it('fills in the code from an invite link, puts that card first and joins with one press', async () => {
    sessionStorage.setItem('kollyan-pending-invite', 'abcd2345');
    mount();
    expect((await screen.findByLabelText('Invite code or link') as HTMLInputElement).value).toBe('ABCD-2345');
    expect(screen.getByText('Looks good. Press Join to get in.')).toBeTruthy();
    expect(screen.getAllByRole('article')[0].textContent).toContain('I have a code or link');
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    await screen.findByRole('dialog', { name: 'You’re in Shamsul Haq Mollah Bari!' });
    expect(sessionStorage.getItem('kollyan-pending-invite')).toBeNull();
    expect(readFund().memberships).toMatchObject([{ user_id: TEST_USER, group_id: TEST_GROUP, role: 'member' }]);
  });

  it('checks a typed code before sending it, and explains a code the server refuses', async () => {
    mount();
    const code = await screen.findByLabelText('Invite code or link'); const join = screen.getByRole('button', { name: 'Join' });
    fireEvent.change(code, { target: { value: 'ABC' } }); fireEvent.click(join);
    expect(screen.getByText(/Invite codes are 8 characters/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.change(code, { target: { value: 'WXYZ6789' } }); fireEvent.click(join);
    expect((await screen.findByRole('alert')).textContent).toContain('That code didn’t work');
    expect(localStorage.getItem(tourKey(TEST_USER))).toBeNull();
    expect(readFund().memberships).toHaveLength(0);
  });

  it('carries the search from the card to the public communities list', async () => {
    mount();
    fireEvent.change(await screen.findByLabelText('Search by name'), { target: { value: 'mirpur' } });
    fireEvent.click(screen.getByRole('button', { name: 'Browse' }));
    expect((await screen.findByLabelText('Search public groups') as HTMLInputElement).value).toBe('mirpur');
    expect(await screen.findByText('Mirpur Residents')).toBeTruthy();
    expect(screen.queryByText('Uttara Sports Club')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choose a different way' }));
    expect(await screen.findByRole('heading', { name: 'How would you like to begin?' })).toBeTruthy();
  });
});

it('does not start the tour for people who already belong to a community', async () => {
  mount();
  await screen.findByRole('navigation', { name: 'Main navigation' });
  expect(screen.queryByRole('dialog')).toBeNull();
});
