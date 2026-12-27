/**
 * The options of `startI18n`.
 */
export type StartI18nOptions = {
  /**
   * The locale to start in, such as one the application remembers for the user, or a list of them, the preferred one first:
   * the first one the application has is chosen, written the same or of the same language, else the source locale. `null` and
   * `undefined` in the list are skipped, such as what `localStorage` gives for a key it does not hold. Without it, it is the
   * `lang` of the document, else the first language of the browser the application has. With it that `lang` never counts:
   * `setLocale(undefined)` goes to the languages of the browser.
   *
   * @example
   * ```ts
   * await startI18n(catalogs, { locale: [localStorage.getItem('locale'), ...navigator.languages] });
   * ```
   */
  readonly locale?: string | readonly (string | null | undefined)[];
};
