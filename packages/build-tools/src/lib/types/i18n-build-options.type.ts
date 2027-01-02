/**
 * The `i18n` option of the plugin for a build in one locale: the templates are compiled in one locale, every message they mark written as the
 * catalog translates it (the options of the compiler extension of `@xaendar/i18n`, `I18nCatalogOptions` of
 * `@xaendar/i18n/compiler`, given as they are). One build is one locale; `I18nRuntimeOptions` is a build holding every one.
 */
export type I18nBuildOptions = {
  /**
   * Left out: a build in one locale is the default.
   */
  readonly mode?: undefined;
  /**
   * The locale of the build, a BCP 47 tag (`it`, `pt-BR`): the one the `@plural` blocks select the category of a number in.
   */
  readonly locale: string;
  /**
   * The translations, by id of message, in the format of the catalogs. Without it the templates keep their own texts (the
   * source locale), and no message is reported missing. A function reads them again when one of `files` changes in the dev server.
   */
  readonly catalog?: Readonly<Record<string, string>> | (() => Readonly<Record<string, string>>);
  /**
   * The files the catalog is read from, which the dev server follows.
   */
  readonly files?: readonly string[];
  /**
   * What a message with no translation does: `'error'` fails the build, `'warning'` keeps its text and warns, `'ignore'`
   * keeps it silently. A translation that is not valid always fails the build. Defaults to `'warning'`.
   */
  readonly missing?: 'error' | 'warning' | 'ignore';
  /**
   * Shows the interface before its translations, for the dev server: every message in the source locale, accented, longer
   * and between brackets, so that a text that reads as usual is not marked and one without its last bracket is cut. The
   * catalogs are not read.
   */
  readonly pseudo?: boolean;
};
