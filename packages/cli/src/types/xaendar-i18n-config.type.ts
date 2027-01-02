import type { I18nMissing } from './i18n-missing.type';
import type { I18nMode } from './i18n-mode.type';
import type { I18nUrl } from './i18n-url.type';

/**
 * The internationalization of a project, as the `i18n` section of its `xaendar.json` declares it. Every path is relative to
 * the folder of the file and stays inside it.
 */
export type XaendarI18nConfig = {
  /**
   * The language the messages of the templates and of the code are written in, a BCP 47 tag (`en`, `pt-BR`).
   */
  sourceLocale: string;
  /**
   * The languages the project is translated into, keyed by their tag: the path of the JSON catalog holding the translations
   * of each one (`{ "it": "locale/messages.it.json" }`), each different from the source language and from the others. A list of
   * paths for a language that takes from other files what its own does not translate
   * (`{ "pt-BR": ["locale/messages.pt-BR.json", "locale/messages.pt.json"] }`): its own file is the first.
   */
  locales?: Record<string, string | readonly string[]>;
  /**
   * The path of the JSON catalog `xd extract-i18n` writes with the messages of the project, `locale/messages.<sourceLocale>.json`
   * by default.
   */
  source?: string;
  /**
   * What a message with no translation is: `warning` by default.
   */
  missing?: I18nMissing;
  /**
   * How the project speaks its languages: `build` by default, one build each, or `runtime`, one build for them all.
   */
  mode?: I18nMode;
  /**
   * Where the language of a page is read, with the mode `runtime` only: `prefix` by default, the first segment of its path
   * (`/it/about`), or `none`, the same URL for every language.
   */
  url?: I18nUrl;
};
