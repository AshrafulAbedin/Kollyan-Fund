// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StoreProvider } from './lib/store';
import { resetFund } from './test/fakeFund';
import App from './App';

vi.mock('./lib/api', async original => ({ ...await original<typeof import('./lib/api')>(), ...(await import('./test/fakeFund')).fakeApi }));
const locate = vi.fn();
const request = vi.fn();
const permission = { state: 'prompt', onchange: null as (() => void) | null };
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><StoreProvider><App/></StoreProvider></QueryClientProvider>);
}
async function openProfileItem(name: RegExp) {
  fireEvent.keyDown(screen.getByRole('button', { name: 'Open profile menu' }), { key: 'Enter' });
  fireEvent.click(await screen.findByRole('menuitem', { name }));
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); resetFund(); locate.mockReset(); request.mockReset();
  permission.state = 'prompt'; permission.onchange = null;
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: locate } });
  Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: vi.fn().mockResolvedValue(permission) } });
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  window.scrollTo = vi.fn();
  vi.stubGlobal('fetch', request);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('focused navigation and explicit permissions', () => {
  it('offers Google-only login with no password form', async () => {
    resetFund(undefined, { signedIn: false }); mount();
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeTruthy();
    expect(screen.queryByText(/demo/i)).toBeNull();
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Create account|Forgot password/i })).toBeNull();
  });
  it('switches themes from the header and remembers the choice', async () => {
    mount(); await screen.findByRole('heading', { level: 1, name: 'Shamsul Haq Mollah Bari' });
    fireEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('kollyan-theme')).toBe('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('kollyan-theme')).toBe('light');
    expect(screen.queryByRole('button', { name: 'Record expense' })).toBeNull();
  });
  it('shows one profile entry point, fewer workspace sections, and grouped files/photos', async () => {
    mount(); await screen.findByRole('heading', { level: 1, name: 'Shamsul Haq Mollah Bari' });
    expect(screen.getAllByRole('button', { name: 'Open profile menu' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Discover groups' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Contributions' })).toBeNull();
    expect(screen.queryByText('More than a fund.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Files & photos' }));
    await screen.findByRole('heading', { name: 'Files & photos' });
    fireEvent.click(screen.getByRole('button', { name: 'Photos' }));
    expect(await screen.findByRole('button', { name: 'Add photos' })).toBeTruthy();
    await openProfileItem(/^Settings/);
    expect(await screen.findByRole('heading', { name: 'Your settings' })).toBeTruthy();
    expect(locate).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled();
  });
  it('asks only on click, handles denial, then separately consents to nearby search and clears results', async () => {
    mount(); await screen.findByRole('heading', { level: 1, name: 'Shamsul Haq Mollah Bari' });
    await openProfileItem(/^Tools & Emergency/);
    expect(await screen.findByRole('heading', { name: 'Tools & Emergency' })).toBeTruthy();
    expect(locate).not.toHaveBeenCalled(); expect(request).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Find nearby places' }) as HTMLButtonElement).disabled).toBe(true);
    locate.mockImplementationOnce((_success, failure) => failure({ code: 1 }));
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('permission was denied'));
    expect(request).not.toHaveBeenCalled();
    locate.mockImplementationOnce(success => success({ coords: { latitude: 23.8103, longitude: 90.4125, accuracy: 40 }, timestamp: 123456 }));
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    await screen.findByText('Location is available for this visit');
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValue({ ok: true, json: async () => ({ elements: [{ type: 'node', id: 1, lat: 23.811, lon: 90.414, tags: { amenity: 'hospital', name: 'Test clinic' } }] }) });
    fireEvent.click(screen.getByRole('button', { name: 'Find nearby places' }));
    await screen.findByText('Test clinic');
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0][1].body)).not.toContain('23.8103');
    fireEvent.click(screen.getByRole('button', { name: 'Clear location' }));
    expect(screen.queryByText('Test clinic')).toBeNull();
    expect(screen.getByRole('button', { name: 'Find nearby places' })).toHaveProperty('disabled', true);
  });
  it('ignores a late geolocation callback after the tools page is closed', async () => {
    let complete: ((position: unknown) => void) | undefined;
    locate.mockImplementation(success => { complete = success; });
    mount(); await screen.findByRole('heading', { level: 1, name: 'Shamsul Haq Mollah Bari' });
    await openProfileItem(/^Tools & Emergency/);
    fireEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    await openProfileItem(/^Settings/);
    act(() => complete?.({ coords: { latitude: 23.81, longitude: 90.41, accuracy: 40 }, timestamp: 123 }));
    await openProfileItem(/^Tools & Emergency/);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Find nearby places' })).toHaveProperty('disabled', true));
    expect(request).not.toHaveBeenCalled();
  });
});
