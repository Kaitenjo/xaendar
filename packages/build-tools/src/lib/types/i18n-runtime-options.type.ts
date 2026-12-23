import type { I18nBuildOptions } from './i18n-build-options.type';

/**
 * The `i18n` option of the plugin for a build holding every locale in one bundle: every message is looked up in the
 * catalog of the `locale` signal of `@xaendar/i18n`, which the application loads (`startI18n`) and changes (`setLocale`)
 * while it runs (the options of the compiler extension of `@xaendar/i18n`, `I18nRuntimeModeOptions` of
 * `@xaendar/i18n/compiler`, given as they are).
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
   * The translations of each other locale, by id of message, in the format of the catalogs: only checked against the
   * messages of the project, never written in its code. Without it nothing is checked.
   */
  readonly catalogs?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * What a message one of the catalogs has no translation for does, as in a build in one locale. Defaults to `'warning'`.
   */
  readonly missing?: I18nBuildOptions['missing'];
};
