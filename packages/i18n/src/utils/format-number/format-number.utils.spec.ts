import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatNumber } = await import('./format-number.utils');
const { CACHE_SIZE } = await import('../format-cache/format-cache.utils');
const { setLocale } = await import('../locale/locale.utils');
const { effect } = await import('@xaendar/core/signals');

afterEach(() => {
  setLocale(undefined);
  vi.restoreAllMocks();
});

describe('formatNumber', () => {
  it('formats with the locale of the options', () => {
    expect(formatNumber(1234.5, { locale: 'de' })).toBe('1.234,5');
    expect(formatNumber(1234.5, { locale: 'en' })).toBe('1,234.5');
  });

  it('formats with the Intl options, and bigint', () => {
    expect(formatNumber(0.12345, { locale: 'en', maximumFractionDigits: 1, style: 'percent' })).toBe('12.3%');
    expect(formatNumber(10n ** 12n, { locale: 'en', notation: 'compact' })).toBe('1T');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatNumber(null)).toBe('');
    expect(formatNumber(undefined)).toBe('');
  });

  it('follows the locale of the application, so that an effect formats again when it changes', async () => {
    setLocale('en');
    const seen: string[] = [];
    const stop = effect(() => { seen.push(formatNumber(1234.5)); });
    await Promise.resolve();

    setLocale('de');
    await Promise.resolve();

    expect(seen).toEqual(['1,234.5', '1.234,5']);
    stop();
  });

  it('never follows the locale of the application when it is given one', async () => {
    const seen: string[] = [];
    setLocale('en');
    const stop = effect(() => { seen.push(formatNumber(1234.5, { locale: 'de' })); });
    await Promise.resolve();

    setLocale('fr');
    await Promise.resolve();

    expect(seen).toEqual(['1.234,5']);
    stop();
  });

  it('creates one Intl.NumberFormat for the same locale and options, however they are written', () => {
    const create = vi.spyOn(Intl, 'NumberFormat');

    formatNumber(1, { locale: 'en', maximumFractionDigits: 2, minimumFractionDigits: 1 });
    formatNumber(2, { minimumFractionDigits: 1, maximumFractionDigits: 2, locale: 'en' });
    formatNumber(3, { locale: 'en', maximumFractionDigits: 2, minimumFractionDigits: 1 });

    expect(create).toHaveBeenCalledTimes(1);
  });

  it('keeps no more formatters than the size of its cache', () => {
    const create = vi.spyOn(Intl, 'NumberFormat');
    for (let i = 0; i < CACHE_SIZE + 1; i++) {
      formatNumber(1, { locale: 'en', maximumSignificantDigits: (i % 21) + 1, minimumFractionDigits: Math.floor(i / 21) });
    }
    expect(create).toHaveBeenCalledTimes(CACHE_SIZE + 1);

    // the oldest was dropped, the latest is kept
    formatNumber(1, { locale: 'en', maximumSignificantDigits: 1, minimumFractionDigits: 0 });
    expect(create).toHaveBeenCalledTimes(CACHE_SIZE + 2);
  });
});
