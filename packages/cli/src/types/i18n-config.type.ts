import type { I18nMissing } from './i18n-missing.type';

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
   * The absolute path of the catalog of each language the project is translated into, by its canonical tag, in the order the
   * file lists them.
   */
  readonly locales: Readonly<Record<string, string>>;
  /**
   * What a message with no translation is.
   */
  readonly missing: I18nMissing;
};
