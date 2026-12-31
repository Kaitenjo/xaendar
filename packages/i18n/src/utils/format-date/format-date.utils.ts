import type { FormatOptions } from '../../types/format-options.type';
import { localeOf, optionsKey, remember } from '../format-cache/format-cache.utils';

/**
 * The `Intl.DateTimeFormat` of each locale and options.
 */
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * Formats a date, a time or both for the locale of the application, or the `locale` of the options.
 *
 * @param value - The `Date`, or its time in milliseconds; `null` and `undefined` (a value not loaded yet) give an empty
 *   string.
 * @param options - The `Intl.DateTimeFormat` options (`dateStyle`, `timeStyle`, `timeZone`, `month: 'long'`…) and a
 *   `locale`. Without any option the date alone is formatted, numerically; without `timeZone` it is written in the one of
 *   the machine, so that a page rendered on the server can show another day or hour once it hydrates.
 * @returns The formatted date.
 * @throws A `RangeError` for an invalid `Date`.
 * @example
 * ```html
 * <time>{formatDate(order.createdAt, { dateStyle: 'medium' })}</time>
 * ```
 */
export function formatDate(value: Date | number | null | undefined, options?: FormatOptions<Intl.DateTimeFormatOptions>): string {
  if (value == null) {
    return '';
  }

  const tag = localeOf(options);
  const key = `${tag}|${optionsKey(options)}`;
  return (dateFormats.get(key) ?? remember(dateFormats, key, new Intl.DateTimeFormat(tag, options))).format(value);
}
