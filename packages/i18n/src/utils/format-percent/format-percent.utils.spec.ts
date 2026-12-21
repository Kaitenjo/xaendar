import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatPercent } = await import('./format-percent.utils');

describe('formatPercent', () => {
  it('formats a ratio as a percentage for a locale', () => {
    expect(formatPercent(0.25, { locale: 'en' })).toBe('25%');
    expect(formatPercent(0.25, { locale: 'de' })).toBe('25\u00a0%');
  });

  it('takes the other Intl options', () => {
    expect(formatPercent(0.1234, { locale: 'en', maximumFractionDigits: 1 })).toBe('12.3%');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatPercent(null)).toBe('');
    expect(formatPercent(undefined)).toBe('');
  });
});
