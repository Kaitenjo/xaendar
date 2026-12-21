import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { CACHE_SIZE, localeOf, optionsKey, remember } = await import('./format-cache.utils');
const { setLocale } = await import('../locale/locale.utils');

afterEach(() => setLocale(undefined));

describe('localeOf', () => {
  it('is the locale of the options, else the one of the application', () => {
    setLocale('it');

    expect(localeOf({ locale: 'fr' })).toBe('fr');
    expect(localeOf({})).toBe('it');
    expect(localeOf(undefined)).toBe('it');
  });
});

describe('optionsKey', () => {
  it('is empty without options', () => {
    expect(optionsKey(undefined)).toBe('');
    expect(optionsKey({})).toBe('');
  });

  it('is the same whatever the order of the properties, leaving out the locale and what is undefined', () => {
    expect(optionsKey({ b: 2, a: 'x', c: undefined, locale: 'it' })).toBe('a=x;b=2;');
    expect(optionsKey({ a: 'x', locale: 'fr', b: 2 })).toBe('a=x;b=2;');
  });

  it('tells apart the values of a property', () => {
    expect(optionsKey({ a: true })).not.toBe(optionsKey({ a: false }));
    expect(optionsKey({ a: 1 })).not.toBe(optionsKey({ b: 1 }));
  });
});

describe('remember', () => {
  it('keeps the formatter and gives it back', () => {
    const cache = new Map<string, object>();
    const formatter = {};

    expect(remember(cache, 'k', formatter)).toBe(formatter);
    expect(cache.get('k')).toBe(formatter);
  });

  it('drops the oldest formatter once the cache is full', () => {
    const cache = new Map<string, number>();
    for (let i = 0; i < CACHE_SIZE; i++) {
      remember(cache, String(i), i);
    }

    remember(cache, 'new', -1);

    expect(cache.size).toBe(CACHE_SIZE);
    expect(cache.has('0')).toBe(false);
    expect(cache.has('1')).toBe(true);
    expect(cache.has('new')).toBe(true);
  });
});
