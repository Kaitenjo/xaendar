/**
 * Checks the locale of a page and gives its canonical form.
 *
 * @param locale - The locale, `RenderOptions.locale`.
 * @returns The tag in its canonical case.
 * @throws A `RangeError` for a text that is no language tag.
 */
export function toPageLocale(locale: string): string {
  try {
    return new Intl.Locale(locale).toString();
  } catch {
    throw new RangeError(`The locale "${locale}" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common`);
  }
}
