import type { FormatOptions } from '../../types/format-options.type';
import { numberFormat } from '../format-number/format-number.utils';

/**
 * Formats an amount of money for the locale of the application, or the `locale` of the options.
 *
 * @param value - The amount; `null` and `undefined` (a value not loaded yet) give an empty string.
 * @param currency - The ISO 4217 code of the currency (`'EUR'`, `'USD'`).
 * @param options - The `Intl.NumberFormat` options (`currencyDisplay`, `minimumFractionDigits`…) and a `locale`.
 * @returns The formatted amount.
 * @throws A `RangeError` for a currency that is no code.
 * @example
 * ```html
 * <p>{formatCurrency(price, 'EUR')}</p>
 * ```
 */
export function formatCurrency(value: number | bigint | null | undefined, currency: string, options?: FormatOptions<Intl.NumberFormatOptions>): string {
  return value == null ? '' : numberFormat(options, 'currency', currency).format(value);
}
