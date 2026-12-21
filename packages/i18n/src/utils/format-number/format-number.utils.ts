import type { FormatOptions } from '../../types/format-options.type';
import { localeOf, optionsKey, remember } from '../format-cache/format-cache.utils';

/**
 * The `Intl.NumberFormat` of each locale and options, shared by `formatNumber`, `formatCurrency` and `formatPercent`.
 */
const numberFormats = new Map<string, Intl.NumberFormat>();

/**
 * Gives the `Intl.NumberFormat` of a locale and options, created once.
 *
 * @param options - The options of the caller.
 * @param style - The style a formatter forces on them, none for the ones of the caller alone.
 * @param currency - The currency of the style `'currency'`.
 * @returns The formatter.
 */
export function numberFormat(options: FormatOptions<Intl.NumberFormatOptions> | undefined, style?: 'currency' | 'percent', currency?: string): Intl.NumberFormat {
  const tag = localeOf(options);
  const key = `${tag}|${style ?? ''}|${currency ?? ''}|${optionsKey(options)}`;
  return numberFormats.get(key) ?? remember(numberFormats, key, new Intl.NumberFormat(tag, style ? { ...options, style, currency } : options));
}

/**
 * Formats a number for the locale of the application, or the `locale` of the options.
 *
 * @param value - The number; `null` and `undefined` (a value not loaded yet) give an empty string.
 * @param options - The `Intl.NumberFormat` options (`maximumFractionDigits`, `notation`, `style: 'unit'`…) and a `locale`.
 * @returns The formatted number.
 * @example
 * ```html
 * <p>{formatNumber(total(), { maximumFractionDigits: 1 })}</p>
 * ```
 */
export function formatNumber(value: number | bigint | null | undefined, options?: FormatOptions<Intl.NumberFormatOptions>): string {
  return value == null ? '' : numberFormat(options).format(value);
}
