import type { I18nMissing } from './i18n-missing.type';
import type { I18nMode } from './i18n-mode.type';
import type { I18nUrl } from './i18n-url.type';

/**
 * The internationalization of a project, read from the `i18n` section of its `xaendar.json` (see `readI18nConfig`): the tags
 * canonical, the paths absolute, the defaults filled in.
 */
export type I18nConfig = {
  /**
   * The folder of the project, holding its `xaendar.json`.
   */
  readonly dir: string;
  /**
   * The language of the messages of the templates and of the code, as `Intl.getCanonicalLocales` writes it.
   */
  readonly sourceLocale: string;
  /**
   * The absolute path of the catalog of the messages of the project.
   */
  readonly source: string;
  /**
   * The absolute paths of the catalogs of each language the project is translated into, by its canonical tag, in the order the
   * file lists them: a message takes the text of the first one that translates it.
   */
  readonly locales: Readonly<Record<string, readonly string[]>>;
  /**
   * What a message with no translation is.
   */
  readonly missing: I18nMissing;
  /**
   * How the project speaks its languages.
   */
  readonly mode: I18nMode;
  /**
   * Where the language of a page is read: `prefix` with the mode `build`, whose languages always have one.
   */
  readonly url: I18nUrl;
};
