import { compileWith } from '@xaendar/compiler/testing';
import { compileServer } from '@xaendar/ssr-compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { i18nExtension } from '../../constants/i18n-extension.constant';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { pluralCategory } = await import('../../../utils/plural-category/plural-category.utils');
const { setLocale } = await import('../../../utils/locale/locale.utils');

afterEach(() => setLocale(undefined));

/**
 * Compiles a template for a side and builds the function selecting the branch of its block, as the module of the template
 * declares it, called with a component reading `value`.
 */
async function selector(template: string, side: 'client' | 'server' = 'client'): Promise<(value: unknown) => number> {
  const result = await compileWith([i18nExtension], template, { signals: ['value'], server: compileServer });
  expect(result.diagnostics).toEqual([]);
  const code = result[side]!;
  const [declaration] = code.match(/function \w+\$selector\(context\) \{\n[\s\S]*?\n\}/)!;
  const select = new Function('_pluralCategory', `${declaration}\nreturn ${/function (\w+\$selector)/.exec(declaration)![1]};`)(pluralCategory) as (this: unknown, context: unknown) => number;
  return value => select.call({ value: () => value }, undefined);
}

describe('declareBlockSelector', () => {
  describe.each(['client', 'server'] as const)('for the %s', side => {
    it('selects the first @case a number is strictly equal to, the category of the locale, then the @other', async () => {
      setLocale('en');
      const select = await selector('@plural (value()) { @case (0) { zero } @case (1.5) { fraction } @one { one } @other { other } }', side);

      expect([0, 1, 1.5, 2, 5].map(select)).toEqual([0, 2, 1, 3, 3]);
    });

    it('selects nothing for null and undefined, whatever the cases', async () => {
      const select = await selector('@plural (value()) { @case (0) { zero } @other { other } }', side);

      expect([null, undefined].map(select)).toEqual([-1, -1]);
      expect(await selector('@select (value()) { @other { other } }', side).then(choose => [null, undefined].map(choose))).toEqual([-1, -1]);
    });

    it.each([
      ['en', [0, 1, 2, 5], [5, 1, 5, 5]],
      ['it', [0, 1, 2, 5], [5, 1, 5, 5]],
      ['ru', [0, 1, 2, 5, 21], [4, 1, 3, 4, 1]],
      ['ar', [0, 1, 2, 3, 11, 100], [0, 1, 2, 3, 4, 5]]
    ])('follows the plural rules of the locale %s, which it reads each time it selects', async (locale, numbers, expected) => {
      const select = await selector('@plural (value()) { @zero { zero } @one { one } @two { two } @few { few } @many { many } @other { other } }', side);
      setLocale(locale);

      expect(numbers.map(select)).toEqual(expected);
    });

    it('falls back on the @other for a category the block does not write, and on a written one only if it has it', async () => {
      setLocale('ru');
      const select = await selector('@plural (value()) { @one { one } @other { other } }', side);

      // 2 is `few` and 5 `many` in Russian: the block writes neither
      expect([1, 2, 5].map(select)).toEqual([0, 1, 1]);
    });

    it('selects the key of a @select strictly, and the @other for any other value', async () => {
      const select = await selector('@select (value()) { @case (\'female\') { f } @case ("male") { m } @other { o } }', side);

      expect(['female', 'male', 'Female', 'none', '', 1].map(select)).toEqual([0, 1, 2, 2, 2, 2]);
    });
  });
});
