import type { FormatOptions } from '../../types/format-options.type';
import { localeOf, optionsKey, remember } from '../format-cache/format-cache.utils';

/**
 * The `Intl.RelativeTimeFormat` of each locale and options.
 */
const relativeFormats = new Map<string, Intl.RelativeTimeFormat>();

/**
 * Formats a distance in time from now (`'in 3 days'`, `'yesterday'`) for the locale of the application, or the
 * `locale` of the options.
 *
 * @param value - The distance, negative for the past; `null` and `undefined` (a value not loaded yet) give an empty
 *   string.
 * @param unit - The unit of the distance: `'second'`, `'minute'`, `'hour'`, `'day'`, `'week'`, `'month'`, `'quarter'`
 *   or `'year'`.
 * @param options - The `Intl.RelativeTimeFormat` options (`numeric: 'auto'`, `style`) and a `locale`.
 * @returns The formatted distance.
 * @example
 * ```html
 * <span>{formatRelativeTime(-2, 'hour')}</span>
 * ```
 */
export function formatRelativeTime(value: number | null | undefined, unit: Intl.RelativeTimeFormatUnit, options?: FormatOptions<Intl.RelativeTimeFormatOptions>): string {
  if (value == null) {
    return '';
  }

  const tag = localeOf(options);
  const key = `${tag}|${optionsKey(options)}`;
  return (relativeFormats.get(key) ?? remember(relativeFormats, key, new Intl.RelativeTimeFormat(tag, options))).format(value, unit);
}
