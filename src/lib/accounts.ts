export type RememberedAccount = { id: string; email: string };
const key = 'kollyan-remembered-accounts';
export function parseAccounts(value: string | null): RememberedAccount[] {
  try {
    const parsed: unknown = JSON.parse(value || '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RememberedAccount => !!item && typeof item.id === 'string' && typeof item.email === 'string' && item.email.length <= 254)
      .map(({ id, email }) => ({ id, email })).slice(0, 10);
  } catch { return []; }
}
export function readAccounts(): RememberedAccount[] { return parseAccounts(localStorage.getItem(key)); }
export function rememberAccount(user: { id: string; email?: string }): void {
  if (!user.email) return;
  const accounts = readAccounts().filter(account => account.id !== user.id && account.email !== user.email);
  // Deliberately store labels only. Nhost owns the single active session;
  // switching to another remembered account requires fresh authentication.
  localStorage.setItem(key, JSON.stringify([{ id: user.id, email: user.email }, ...accounts].slice(0, 10)));
}
export function forgetAccount(id: string): void { localStorage.setItem(key, JSON.stringify(readAccounts().filter(account => account.id !== id))); }
export function validatePassword(password: string, confirmation: string): void {
  if (password.length < 12) throw new Error('PASSWORD_LENGTH');
  if (password !== confirmation) throw new Error('PASSWORD_MISMATCH');
}
export function recoveryRedirect(): string {
  const url = new URL(location.origin); url.searchParams.set('flow', 'recovery'); return url.toString();
}
