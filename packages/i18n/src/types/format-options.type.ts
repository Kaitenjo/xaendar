/**
 * The options of a formatter: those of the `Intl` formatter it builds, and the locale to format with.
 *
 * @template Options - The options of the `Intl` formatter (`Intl.NumberFormatOptions`, `Intl.DateTimeFormatOptions`…).
 */
export type FormatOptions<Options> = Options & {
  /**
   * The BCP 47 tag of the locale (`'it'`, `'en-GB'`) to format with. Without it the formatter reads the `locale`
   * signal, so the binding calling it formats again when the locale changes.
   */
  readonly locale?: string;
};
