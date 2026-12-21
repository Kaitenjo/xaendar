import type { FormatOptions } from '../../types/format-options.type';
import { localeOf, optionsKey, remember } from '../format-cache/format-cache.utils';

/**
 * The `Intl.ListFormat` of each locale and options.
 */
const listFormats = new Map<string, Intl.ListFormat>();

/**
 * Joins the items of a list as a sentence does (`'red, green, and blue'`) for the locale of the application, or the
 * `locale` of the options.
 *
 * @param items - The items; `null` and `undefined` (a value not loaded yet) give an empty string.
 * @param options - The `Intl.ListFormat` options (`type: 'disjunction'`, `style`) and a `locale`.
 * @returns The formatted list.
 * @example
 * ```html
 * <p>{formatList(tags(), { type: 'disjunction' })}</p>
 * ```
 */
export function formatList(items: Iterable<string> | null | undefined, options?: FormatOptions<Intl.ListFormatOptions>): string {
  if (items == null) {
    return '';
  }

  const tag = localeOf(options);
  const key = `${tag}|${optionsKey(options)}`;
  return (listFormats.get(key) ?? remember(listFormats, key, new Intl.ListFormat(tag, options))).format(items);
}
