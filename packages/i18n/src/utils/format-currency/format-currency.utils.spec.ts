import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatCurrency } = await import('./format-currency.utils');
const { formatNumber } = await import('../format-number/format-number.utils');

describe('formatCurrency', () => {
  it('formats an amount in a currency for a locale', () => {
    expect(formatCurrency(1234.5, 'EUR', { locale: 'de' })).toBe('1.234,50\u00a0€');
    expect(formatCurrency(1234.5, 'USD', { locale: 'en' })).toBe('$1,234.50');
  });

  it('takes the other Intl options, and never keeps the style of a formatNumber of the same options', () => {
    expect(formatCurrency(5, 'EUR', { locale: 'en', currencyDisplay: 'name' })).toBe('5.00 euros');
    expect(formatNumber(5, { locale: 'en', currencyDisplay: 'name' })).toBe('5');
  });

  it('tells two currencies apart', () => {
    expect(formatCurrency(1, 'EUR', { locale: 'en' })).toBe('€1.00');
    expect(formatCurrency(1, 'GBP', { locale: 'en' })).toBe('£1.00');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatCurrency(null, 'EUR')).toBe('');
    expect(formatCurrency(undefined, 'EUR')).toBe('');
  });

  it('rejects a currency that is no code', () => {
    expect(() => formatCurrency(1, 'euro', { locale: 'en' })).toThrow(RangeError);
  });
});
