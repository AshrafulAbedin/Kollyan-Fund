import { describe, expect, it } from 'vitest';
import { countdown, intervalProgress, prayerSchedule, relativeBearing, reliableHeading, validPoint } from './prayer';
import { approximatePoint, distanceMeters, nearbyQuery, parseNearby, placeMapUrl } from './nearby';
import { parseAccounts, validatePassword } from './accounts';

const dhaka = { latitude: 23.8103, longitude: 90.4125 };
const preferences = { method: 'Karachi' as const, madhab: 'Hanafi' as const, timeZone: 'Asia/Dhaka' };
const dateInDhaka = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(date);

describe('prayer schedule and compass rules', () => {
  it('orders five daily prayer starts and calculates a west-northwest Qibla from Dhaka', () => {
    const result = prayerSchedule(dhaka, new Date('2026-11-07T12:00:00+06:00'), preferences);
    expect(result.slots.map(slot => slot.id)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
    result.slots.forEach((slot, index) => {
      expect(slot.end.getTime()).toBeGreaterThan(slot.start.getTime());
      if (index > 0) expect(slot.start.getTime()).toBeGreaterThan(result.slots[index - 1].start.getTime());
    });
    expect(result.qibla).toBeGreaterThan(277); expect(result.qibla).toBeLessThan(279);
  });
  it('uses the chosen calendar date across UTC midnight, and handles the overnight Isha interval', () => {
    const beforeFajr = prayerSchedule(dhaka, new Date('2026-11-08T00:30:00+06:00'), preferences);
    expect(beforeFajr.current?.id).toBe('isha'); expect(beforeFajr.next.id).toBe('fajr');
    expect(dateInDhaka(beforeFajr.next.start)).toBe('2026-11-08');
    const afterIsha = prayerSchedule(dhaka, new Date('2026-11-07T23:30:00+06:00'), preferences);
    expect(dateInDhaka(afterIsha.next.start)).toBe('2026-11-08');
  });
  it('uses sunrise as the end of the Fajr display interval rather than Dhuhr', () => {
    const result = prayerSchedule(dhaka, new Date('2026-11-07T08:00:00+06:00'), preferences);
    expect(result.slots[0].end).toEqual(result.sunrise);
    expect(result.current).toBeNull(); expect(result.next.id).toBe('dhuhr');
  });
  it('clamps progress and countdowns outside the interval', () => {
    const start = new Date('2026-01-01T00:00Z'), end = new Date('2026-01-01T02:00Z');
    expect(intervalProgress(start, end, new Date('2025-12-31T23:00Z'))).toBe(0);
    expect(intervalProgress(start, end, new Date('2026-01-01T01:00Z'))).toBe(50);
    expect(intervalProgress(start, end, new Date('2026-01-01T03:00Z'))).toBe(100);
    expect(countdown(end, start)).toEqual({ hours: 2, minutes: 0, seconds: 0 });
    expect(countdown(start, end)).toEqual({ hours: 0, minutes: 0, seconds: 0 });
  });
  it('does not turn relative orientation or inaccurate sensor data into a north bearing', () => {
    expect(reliableHeading({ alpha: 50, absolute: false })).toBeNull();
    expect(reliableHeading({ alpha: null, absolute: true })).toBeNull();
    expect(reliableHeading({ alpha: 50, absolute: true })).toBe(310);
    expect(reliableHeading({ alpha: null, webkitCompassHeading: 0, webkitCompassAccuracy: 10 })).toBe(0);
    expect(reliableHeading({ alpha: null, webkitCompassHeading: 15, webkitCompassAccuracy: -1 })).toBeNull();
    expect(relativeBearing(278, 350)).toBe(288);
  });
  it('rejects invalid coordinates before calculating anything', () => {
    expect(validPoint({ latitude: NaN, longitude: 0 })).toBe(false);
    expect(() => prayerSchedule({ latitude: 91, longitude: 0 }, new Date(), preferences)).toThrow('PRAYER_UNAVAILABLE');
  });
});

describe('nearby search privacy and data handling', () => {
  it('rounds coordinates before constructing a bounded query', () => {
    expect(approximatePoint(dhaka)).toEqual({ latitude: 23.81, longitude: 90.413 });
    const query = nearbyQuery(dhaka);
    expect(query).toContain('around:3000,23.81,90.413');
    expect(query).not.toContain('23.8103'); expect(query).not.toContain('90.4125');
    expect(() => nearbyQuery({ latitude: Infinity, longitude: 0 })).toThrow();
  });
  it('validates, deduplicates and sorts nodes and area centres by distance', () => {
    const payload = { elements: [
      { type: 'way', id: 2, center: { lat: 23.82, lon: 90.42 }, tags: { amenity: 'hospital', name: 'Farther' } },
      { type: 'node', id: 1, lat: 23.8104, lon: 90.4126, tags: { amenity: 'clinic', name: 'Near', 'name:bn': 'কাছে' } },
      { type: 'node', id: 1, lat: 23.8104, lon: 90.4126, tags: { amenity: 'clinic', name: 'Duplicate' } },
      { type: 'node', id: 3, lat: 999, lon: 90, tags: { amenity: 'hospital', name: 'Invalid' } },
    ] };
    const result = parseNearby(payload, dhaka, 'bn');
    expect(result).toHaveLength(2); expect(result[0].name).toBe('কাছে'); expect(result[0].distance).toBeLessThan(result[1].distance);
    expect(distanceMeters(dhaka, dhaka)).toBe(0);
    expect(placeMapUrl(result[0])).toMatch(/^https:\/\/www.openstreetmap.org\//);
    expect(() => parseNearby({}, dhaka, 'en')).toThrow('NEARBY_UNAVAILABLE');
  });
});

describe('account safety', () => {
  it('keeps remembered account labels without carrying password or token fields', () => {
    expect(parseAccounts(JSON.stringify([{ id: 'user', email: 'test@example.com', password: 'never-store', access_token: 'never-store' }, { email: 'invalid' }]))).toEqual([{ id: 'user', email: 'test@example.com' }]);
    expect(parseAccounts('{bad')).toEqual([]);
  });
  it('requires a long matching replacement password', () => {
    expect(() => validatePassword('short', 'short')).toThrow('PASSWORD_LENGTH');
    expect(() => validatePassword('a-long-password', 'does-not-match')).toThrow('PASSWORD_MISMATCH');
    expect(() => validatePassword('a-long-password', 'a-long-password')).not.toThrow();
  });
});
