import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatDate } = await import('./format-date.utils');
const { setLocale } = await import('../locale/locale.utils');

const DATE = new Date(Date.UTC(2026, 11, 25, 15, 30));

afterEach(() => setLocale(undefined));

describe('formatDate', () => {
  it('formats the date alone, numerically, without options', () => {
    expect(formatDate(DATE, { locale: 'en', timeZone: 'UTC' })).toBe('12/25/2026');
    expect(formatDate(DATE, { locale: 'it', timeZone: 'UTC' })).toBe('25/12/2026');
  });

  it('formats a time in milliseconds as the date of it', () => {
    expect(formatDate(DATE.getTime(), { locale: 'en', timeZone: 'UTC' })).toBe('12/25/2026');
  });

  it('formats with the Intl options', () => {
    expect(formatDate(DATE, { locale: 'en', timeZone: 'UTC', dateStyle: 'long', timeStyle: 'short' })).toMatch(/^December 25, 2026 at 3:30\sPM$/);
    expect(formatDate(DATE, { locale: 'it', timeZone: 'UTC', month: 'long', day: 'numeric' })).toBe('25 dicembre');
  });

  it('follows the locale of the application', () => {
    setLocale('de');

    expect(formatDate(DATE, { timeZone: 'UTC' })).toBe('25.12.2026');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatDate(null)).toBe('');
    expect(formatDate(undefined)).toBe('');
  });

  it('rejects an invalid date', () => {
    expect(() => formatDate(new Date(NaN), { locale: 'en' })).toThrow(RangeError);
  });
});
