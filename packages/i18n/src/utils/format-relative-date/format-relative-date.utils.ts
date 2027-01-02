import type { FormatOptions } from '../../types/format-options.type';
import { formatRelativeTime } from '../format-relative-time/format-relative-time.utils';

/**
 * Each unit, its length in seconds and the number of it, once rounded, from which the next unit is used. A month and a
 * year are the average ones of the calendar.
 */
const UNITS: readonly (readonly [unit: Intl.RelativeTimeFormatUnit, seconds: number, limit: number])[] = [
  ['second', 1, 60],
  ['minute', 60, 60],
  ['hour', 3600, 24],
  ['day', 86400, 7],
  ['week', 604800, 4],
  ['month', 2629746, 12],
  ['year', 31556952, Infinity]
];

/**
 * Formats how far a date is from another one, usually the current time (`'2 hours ago'`, `'in 3 days'`), in the unit
 * that suits the distance, for the locale of the application, or the `locale` of the options.
 *
 * It counts the time elapsed, not the days of the calendar: with `numeric: 'auto'` a date of 20 hours ago is
 * `'20 hours ago'` even if it was yesterday, and one of 26 days ago `'last month'` even in the same month. It never reads
 * the clock: with a signal as `now`, the text follows it.
 *
 * @param value - The date, or its time in milliseconds; `null` and `undefined` (a value not loaded yet) give an empty
 *   string.
 * @param now - The date the distance is counted from, or its time in milliseconds.
 * @param options - The `Intl.RelativeTimeFormat` options (`numeric: 'auto'`, `style`) and a `locale`.
 * @returns The formatted distance.
 * @throws A `RangeError` for an invalid date.
 * @example
 * ```html
 * <time>{formatRelativeDate(post.date, now())}</time>
 * ```
 */
export function formatRelativeDate(value: Date | number | null | undefined, now: Date | number, options?: FormatOptions<Intl.RelativeTimeFormatOptions>): string {
  if (value == null) {
    return '';
  }

  const distance = (Number(value) - Number(now)) / 1000;
  // An invalid date is under no limit: the formatter of the last unit throws
  const [unit, seconds] = UNITS.find(([, seconds, limit]) => Math.abs(Math.round(distance / seconds)) < limit) ?? UNITS[6];
  return formatRelativeTime(Math.round(distance / seconds), unit, options);
}
