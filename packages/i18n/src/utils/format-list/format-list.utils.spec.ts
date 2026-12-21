import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { formatList } = await import('./format-list.utils');
const { setLocale } = await import('../locale/locale.utils');

afterEach(() => setLocale(undefined));

describe('formatList', () => {
  it('joins the items as a sentence does', () => {
    expect(formatList(['red', 'green', 'blue'], { locale: 'en' })).toBe('red, green, and blue');
    expect(formatList(['rosso', 'verde', 'blu'], { locale: 'it' })).toBe('rosso, verde e blu');
  });

  it('takes any iterable, and the Intl options', () => {
    expect(formatList(new Set(['a', 'b']), { locale: 'en', type: 'disjunction' })).toBe('a or b');
  });

  it('follows the locale of the application', () => {
    setLocale('it');

    expect(formatList(['a', 'b'])).toBe('a e b');
  });

  it('gives an empty string for null and undefined', () => {
    expect(formatList(null)).toBe('');
    expect(formatList(undefined)).toBe('');
  });
});
