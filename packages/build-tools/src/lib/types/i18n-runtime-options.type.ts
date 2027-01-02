import type { I18nBuildOptions } from './i18n-build-options.type';

/**
 * The translations of the locales of a project, by locale, then by id of message, in the format of the catalogs.
 */
export type I18nRuntimeCatalogs = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * The `i18n` option of the plugin for a build holding every locale in one bundle: every message is looked up in the
 * catalog of the `locale` signal of `@xaendar/i18n`, which the application loads (`startI18n`, given the default export of
 * `virtual:xaendar-i18n`) and changes (`setLocale`) while it runs. The compiler extension of `@xaendar/i18n` gets `mode`,
 * `sourceLocale`, `catalogs` and `missing` (`I18nRuntimeModeOptions` of `@xaendar/i18n/compiler`).
 */
export type I18nRuntimeOptions = {
  /**
   * Discriminant telling a build holding every locale.
   */
  readonly mode: 'runtime';
  /**
   * The locale the messages are written in, a BCP 47 tag (`en`), whose texts stay in the code.
   */
  readonly sourceLocale: string;
  /**
   * The translations of each other locale: compiled into the modules the application loads and checked against the messages
   * of the project. A function reads them again when one of `files` changes in the dev server. Without it the application
   * speaks the source locale only.
   */
  readonly catalogs?: I18nRuntimeCatalogs | (() => I18nRuntimeCatalogs);
  /**
   * The files each catalog is read from, by locale: the errors name them, and the dev server follows them.
   */
  readonly files?: Readonly<Record<string, readonly string[]>>;
  /**
   * Where the locale of a page is read: `'prefix'`, the first segment of its path below the `base` of Vite (`/it/about`),
   * each locale then having its `index.html` and its `<base href>`; `'none'`, the same URLs for every locale and one
   * `index.html`. Defaults to `'prefix'`.
   */
  readonly url?: 'prefix' | 'none';
  /**
   * What a message one of the catalogs has no translation for does, as in a build in one locale. Defaults to `'warning'`.
   */
  readonly missing?: I18nBuildOptions['missing'];
  /**
   * Shows the interface before its translations, for the dev server: every message in the source locale, accented, longer
   * and between brackets, so that a text that reads as usual is not marked and one without its last bracket is cut. The
   * catalogs are not read.
   */
  readonly pseudo?: boolean;
};
