import type { MissingTranslation } from './missing-translation.type';

/**
 * The options of the extension of `@xaendar/i18n` for a build in one locale: the template is compiled in it, every
 * message it marks written as the catalog translates it.
 */
export type I18nBuildModeOptions = {
  /**
   * Left out: a build in one locale is the default (see `I18nRuntimeModeOptions` for the other one).
   */
  readonly mode?: undefined;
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
  readonly missing?: MissingTranslation;
  /**
   * Shows the interface before its translations: every message is written from its own text, accented, longer and between
   * brackets (see `toPseudoMessage`), and `catalog` and `missing` are not read. The `locale` is the one of the source.
   */
  readonly pseudo?: boolean;
};
