import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatRelativeTime } = await import('./format-relative-time.utils');
const { setLocale } = await import('../locale/locale.utils');

afterEach(() => setLocale(undefined));

describe('formatRelativeTime', () => {
  it('formats a distance in the past and in the future', () => {
    expect(formatRelativeTime(-2, 'hour', { locale: 'en' })).toBe('2 hours ago');
    expect(formatRelativeTime(3, 'day', { locale: 'en' })).toBe('in 3 days');
    expect(formatRelativeTime(-1, 'day', { locale: 'it', numeric: 'auto' })).toBe('ieri');
  });

  it('follows the locale of the application', () => {
    setLocale('it');

    expect(formatRelativeTime(2, 'day')).toBe('tra 2 giorni');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatRelativeTime(null, 'day')).toBe('');
    expect(formatRelativeTime(undefined, 'day')).toBe('');
  });
});
