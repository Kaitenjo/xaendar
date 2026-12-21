import type { FormatOptions } from '../../types/format-options.type';
import { localeOf, optionsKey, remember } from '../format-cache/format-cache.utils';

/**
 * The `Intl.PluralRules` of each locale and options.
 */
const pluralRules = new Map<string, Intl.PluralRules>();

/**
 * Tells which plural form of the locale of the application, or of the `locale` of the options, a number takes.
 *
 * @param value - The number.
 * @param options - The `Intl.PluralRules` options (`type: 'ordinal'`, the digits) and a `locale`.
 * @returns The category: `'zero'`, `'one'`, `'two'`, `'few'`, `'many'` or `'other'`, the ones the locale has.
 * @example
 * ```ts
 * pluralCategory(1, { locale: 'en' }); // 'one'
 * pluralCategory(3, { locale: 'ar' }); // 'few'
 * ```
 */
export function pluralCategory(value: number, options?: FormatOptions<Intl.PluralRulesOptions>): Intl.LDMLPluralRule {
  const tag = localeOf(options);
  const key = `${tag}|${optionsKey(options)}`;
  return (pluralRules.get(key) ?? remember(pluralRules, key, new Intl.PluralRules(tag, options))).select(value);
}
