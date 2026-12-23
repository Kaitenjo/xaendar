import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CompiledMessage } from '../../types/compiled-message.type';

await vi.hoisted(async () => (await import('@xaendar/signals')).loadSignals());

const { startI18n } = await import('../start-i18n/start-i18n.utils');
const { setLocale } = await import('../locale/locale.utils');
const { _translateChoice } = await import('./translate-choice.utils');

const ITEMS: CompiledMessage = [['count', 0, { '=0': 'none', '=1.5': 'half', one: 'one', other: [['count'], ' items'] }]];
const WHO: CompiledMessage = [['gender', 1, { female: 'she', '1': 'first', other: ['they, ', ['name'], [1, 'x']] }]];

beforeAll(() => startI18n({
  sourceLocale: 'en',
  locales: { ru: () => Promise.resolve({ default: { items: [['count', 0, { one: 'один', few: [['count'], ' товара'], other: 'товаров' }]] } }) }
}, { locale: 'en' }));

afterEach(() => setLocale('en'));

describe('_translateChoice', () => {
  it.each<[unknown, string]>([
    [0, 'none'],
    [-0, 'none'],
    [1, 'one'],
    [1.5, 'half'],
    [2, '2 items'],
    [NaN, 'NaN items'],
    // Only the same value is an exact one, as in a @switch
    ['0', '0 items'],
    [null, ''],
    [undefined, '']
  ])('gives the text of a plural for %o', (count, expected) => {
    expect(_translateChoice('missing', ITEMS, count, { count: () => count })).toBe(expected);
  });

  it('selects with the categories of the locale, also in the text of the template', async () => {
    const texts = (id: string) => [0, 1, 3, 5, 21].map(count => _translateChoice(id, ITEMS, count, { count: () => count }));

    await setLocale('ru');
    expect(texts('items')).toEqual(['товаров', 'один', '3 товара', 'товаров', 'один']);
    expect(texts('missing')).toEqual(['none', 'one', '3 items', '5 items', 'one']);
  });

  it.each<[unknown, string]>([
    ['female', 'she'],
    ['other', 'they, '],
    ['male', 'they, '],
    ['toString', 'they, '],
    ['', 'they, '],
    ['1', 'first'],
    [1, 'they, '],
    [null, '']
  ])('gives the text of a select for %o, a value not known an empty one', (gender, expected) => {
    expect(_translateChoice('who', WHO, gender, { name: () => null })).toBe(expected);
    expect(_translateChoice('who', WHO, gender)).toBe(expected);
  });

  it('evaluates only what the branch selected writes', () => {
    const count = vi.fn(() => 2);

    expect(_translateChoice('missing', ITEMS, 1, { count })).toBe('one');
    expect(count).not.toHaveBeenCalled();
    expect(_translateChoice('missing', ITEMS, 2, { count })).toBe('2 items');
    expect(count).toHaveBeenCalledTimes(1);
  });
});
