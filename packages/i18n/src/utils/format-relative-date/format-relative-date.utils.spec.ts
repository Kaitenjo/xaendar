import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatRelativeDate } = await import('./format-relative-date.utils');
const { setLocale } = await import('../locale/locale.utils');

const NOW = new Date('2027-01-02T12:00:00Z');
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Formats in English the date a number of seconds after `NOW`.
 */
function format(seconds: number, options?: Intl.RelativeTimeFormatOptions): string {
  return formatRelativeDate(new Date(NOW.getTime() + seconds * 1000), NOW, { locale: 'en', ...options });
}

afterEach(() => setLocale(undefined));

describe('formatRelativeDate', () => {
  it.each([
    [-59.4, '59 seconds ago'],
    [-59.6, '1 minute ago'],
    [-59.4 * MINUTE, '59 minutes ago'],
    [-59.6 * MINUTE, '1 hour ago'],
    [-2 * HOUR, '2 hours ago'],
    [-23.6 * HOUR, '1 day ago'],
    [-6 * DAY, '6 days ago'],
    [-7 * DAY, '1 week ago'],
    [-27 * DAY, '1 month ago'],
    [-340 * DAY, '11 months ago'],
    [-360 * DAY, '1 year ago'],
    [-3650 * DAY, '10 years ago'],
    [3 * DAY, 'in 3 days']
  ])('chooses the unit of a distance of %d seconds', (seconds, text) => {
    expect(format(seconds)).toBe(text);
  });

  it('passes the options on', () => {
    expect(format(0, { numeric: 'auto' })).toBe('now');
    expect(format(-27 * DAY, { numeric: 'auto' })).toBe('last month');
  });

  it('takes times in milliseconds and follows the locale of the application', () => {
    setLocale('it');

    expect(formatRelativeDate(NOW.getTime() - 2 * HOUR * 1000, NOW.getTime())).toBe('2 ore fa');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatRelativeDate(null, NOW)).toBe('');
    expect(formatRelativeDate(undefined, NOW)).toBe('');
  });

  it('throws for an invalid date', () => {
    expect(() => formatRelativeDate(new Date('no'), NOW)).toThrow(RangeError);
    expect(() => formatRelativeDate(NOW, NaN)).toThrow(RangeError);
  });
});
