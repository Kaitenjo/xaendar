/**
 * The options of `startI18n`.
 */
export type StartI18nOptions = {
  /**
   * The locale to start in, such as one the application remembers for the user, chosen among the ones of the project as
   * the detected one is. Without it, it is the `lang` of the document, else the language of the browser.
   */
  readonly locale?: string;
};
