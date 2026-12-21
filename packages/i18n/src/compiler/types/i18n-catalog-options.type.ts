/**
 * The options of the extension of `@xaendar/i18n` for a compilation (`CompileOptions.extensionOptions['@xaendar/i18n']`,
 * the `i18n` option of the Vite plugin): the template is compiled in one locale, every message it marks written as the
 * catalog translates it.
 */
export type I18nCatalogOptions = {
  /**
   * The locale of the compilation, a BCP 47 tag (`it`, `pt-BR`): the one the `@plural` blocks select the category of a
   * number in, whatever the `locale` signal or the `lang` of the page say.
   */
  readonly locale: string;
  /**
   * The translations, by id of message, in the format of the catalogs (see `extractMessages`). Without it the templates are
   * compiled with their own texts, the source locale, and `missing` is never read.
   */
  readonly catalog?: Readonly<Record<string, string>>;
  /**
   * What a message the catalog has no translation for does (an id missing, or a translation that is an empty text):
   * `'error'` fails the compilation, `'warning'` keeps the text of the template and reports it, `'ignore'` keeps it
   * silently. A translation that is not valid is always an error. Defaults to `'warning'`.
   */
  readonly missing?: 'error' | 'warning' | 'ignore';
};
