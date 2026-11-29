import { CalculationMethod, Coordinates, Madhab, PrayerTimes, Qibla } from 'adhan';

export type GeoPoint = { latitude: number; longitude: number };
export type PrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type PrayerMethod = 'Karachi' | 'MuslimWorldLeague' | 'Egyptian' | 'UmmAlQura' | 'NorthAmerica';
export type PrayerPreferences = { method: PrayerMethod; madhab: 'Hanafi' | 'Shafi'; timeZone: string };
export type PrayerSlot = { id: PrayerId; start: Date; end: Date };
export const prayerNames: Record<PrayerId, [string, string]> = {
  fajr: ['Fajr', 'ফজর'], dhuhr: ['Dhuhr', 'যোহর'], asr: ['Asr', 'আসর'],
  maghrib: ['Maghrib', 'মাগরিব'], isha: ['Isha', 'এশা'],
};
export const prayerMethods: PrayerMethod[] = ['Karachi', 'MuslimWorldLeague', 'Egyptian', 'UmmAlQura', 'NorthAmerica'];
export function validPoint(point: GeoPoint): boolean {
  return Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180;
}
export function validTimeZone(value: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(); return true; } catch { return false; }
}
export function defaultPrayerPreferences(): PrayerPreferences {
  return { method: 'Karachi', madhab: 'Hanafi', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dhaka' };
}
export function readPrayerPreferences(): PrayerPreferences {
  const defaults = defaultPrayerPreferences();
  try {
    const saved = JSON.parse(localStorage.getItem('kollyan-prayer-preferences') || '{}');
    return {
      method: prayerMethods.includes(saved.method) ? saved.method : defaults.method,
      madhab: saved.madhab === 'Shafi' ? 'Shafi' : 'Hanafi',
      timeZone: typeof saved.timeZone === 'string' && validTimeZone(saved.timeZone) ? saved.timeZone : defaults.timeZone,
    };
  } catch { return defaults; }
}
// Adhan expects calendar components in a Date, and returns absolute UTC instants.
// Derive those calendar components in the chosen timezone, not the host timezone.
export function prayerSchedule(point: GeoPoint, now: Date, preferences: PrayerPreferences) {
  if (!validPoint(point) || !validTimeZone(preferences.timeZone)) throw new Error('PRAYER_UNAVAILABLE');
  const parts = new Intl.DateTimeFormat('en', { timeZone: preferences.timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  const day = new Date(part('year'), part('month') - 1, part('day'), 12);
  const parameters = CalculationMethod[preferences.method]();
  parameters.madhab = Madhab[preferences.madhab];
  const coordinates = new Coordinates(point.latitude, point.longitude);
  const times = new PrayerTimes(coordinates, day, parameters);
  const nextDay = new Date(day); nextDay.setDate(nextDay.getDate() + 1);
  const previousDay = new Date(day); previousDay.setDate(previousDay.getDate() - 1);
  const tomorrow = new PrayerTimes(coordinates, nextDay, parameters);
  const yesterday = new PrayerTimes(coordinates, previousDay, parameters);
  const slots: PrayerSlot[] = [
    { id: 'fajr', start: times.fajr, end: times.sunrise },
    { id: 'dhuhr', start: times.dhuhr, end: times.asr },
    { id: 'asr', start: times.asr, end: times.maghrib },
    { id: 'maghrib', start: times.maghrib, end: times.isha },
    { id: 'isha', start: times.isha, end: tomorrow.fajr },
  ];
  if (slots.some(s => !Number.isFinite(s.start.getTime()) || !Number.isFinite(s.end.getTime()) || s.end <= s.start)) throw new Error('PRAYER_UNAVAILABLE');
  const next = slots.find(s => s.start.getTime() > now.getTime()) || { id: 'fajr' as const, start: tomorrow.fajr, end: tomorrow.sunrise };
  const current = slots.find(s => now >= s.start && now < s.end)
    || (now < times.fajr && now >= yesterday.isha ? { id: 'isha' as const, start: yesterday.isha, end: times.fajr } : null);
  return { slots, next, current, sunrise: times.sunrise, qibla: Qibla(coordinates) };
}
export function intervalProgress(start: Date, end: Date, now: Date): number {
  const duration = end.getTime() - start.getTime();
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  return Math.max(0, Math.min(100, (now.getTime() - start.getTime()) / duration * 100));
}
export function countdown(target: Date, now: Date): { hours: number; minutes: number; seconds: number } {
  const seconds = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
  return { hours: Math.floor(seconds / 3600), minutes: Math.floor(seconds / 60) % 60, seconds: seconds % 60 };
}
export function normaliseBearing(degrees: number) { return ((degrees % 360) + 360) % 360; }
export function relativeBearing(qibla: number, heading: number) { return normaliseBearing(qibla - heading); }
export function reliableHeading(event: { absolute?: boolean; alpha: number | null; webkitCompassHeading?: number; webkitCompassAccuracy?: number }): number | null {
  if (Number.isFinite(event.webkitCompassHeading) && event.webkitCompassHeading! >= 0
    && (event.webkitCompassAccuracy === undefined || (event.webkitCompassAccuracy >= 0 && event.webkitCompassAccuracy <= 30))) return normaliseBearing(event.webkitCompassHeading!);
  if (event.absolute && event.alpha !== null && Number.isFinite(event.alpha)) return normaliseBearing(360 - event.alpha);
  return null;
}
