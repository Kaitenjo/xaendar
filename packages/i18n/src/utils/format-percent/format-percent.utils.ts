import type { FormatOptions } from '../../types/format-options.type';
import { numberFormat } from '../format-number/format-number.utils';

/**
 * Formats a ratio as a percentage for the locale of the application, or the `locale` of the options.
 *
 * @param value - The ratio, `0.25` for 25%; `null` and `undefined` (a value not loaded yet) give an empty string.
 * @param options - The `Intl.NumberFormat` options (`maximumFractionDigits`…) and a `locale`.
 * @returns The formatted percentage.
 * @example
 * ```html
 * <p>{formatPercent(progress())}</p>
 * ```
 */
export function formatPercent(value: number | bigint | null | undefined, options?: FormatOptions<Intl.NumberFormatOptions>): string {
  return value == null ? '' : numberFormat(options, 'percent').format(value);
}
