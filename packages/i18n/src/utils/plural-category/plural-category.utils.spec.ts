import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { pluralCategory } = await import('./plural-category.utils');
const { setLocale } = await import('../locale/locale.utils');

afterEach(() => setLocale(undefined));

describe('pluralCategory', () => {
  it('gives the plural form of a number in a locale', () => {
    expect(pluralCategory(1, { locale: 'en' })).toBe('one');
    expect(pluralCategory(2, { locale: 'en' })).toBe('other');
    expect(pluralCategory(3, { locale: 'ar' })).toBe('few');
    expect(pluralCategory(0, { locale: 'ar' })).toBe('zero');
  });

  it('gives the ordinal form with the Intl options', () => {
    expect(pluralCategory(2, { locale: 'en', type: 'ordinal' })).toBe('two');
  });

  it('follows the locale of the application', () => {
    setLocale('ru');

    expect(pluralCategory(5)).toBe('many');
  });
});
