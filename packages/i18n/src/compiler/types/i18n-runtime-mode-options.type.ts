import type { MissingTranslation } from './missing-translation.type';

/**
 * The options of the extension of `@xaendar/i18n` for a build holding every locale in one bundle: a message is compiled
 * into the lookup of its translation in the catalog of the `locale` signal, which `startI18n` and `setLocale` load.
 */
export type I18nRuntimeModeOptions = {
  /**
   * Discriminant telling a build holding every locale.
   */
  readonly mode: 'runtime';
  /**
   * The locale the messages are written in, a BCP 47 tag (`en`): their texts stay in the code, shown in that locale and for
   * a message without translation.
   */
  readonly sourceLocale: string;
  /**
   * The translations of each other locale, by id of message, in the format of the catalogs: checked against the
   * messages the compilation reads, and read for where each language writes the elements, never written in the code, which reads
   * the compiled ones (see `compileCatalog`): give the ones the application loads. Without it nothing is checked, every message
   * holding elements is compiled as one whose elements a language may move, and an element a language nests elsewhere than the
   * source shows its text alone there.
   */
  readonly catalogs?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * The name the code calls each message by in place of its id, shorter (see `nameMessages`): give the ones the catalogs are
   * compiled with, a message left out being one no language translates. Without it the code writes the ids.
   */
  readonly names?: Readonly<Record<string, string>>;
  /**
   * What a message one of the catalogs has no translation for does, as in a build in one locale: it shows the text of the
   * source in that locale. A translation that is not valid is always an error. Defaults to `'warning'`.
   */
  readonly missing?: MissingTranslation;
  /**
   * Shows the interface before its translations, as in a build in one locale: the messages are written in the code in the
   * source locale, with no lookup, so a change of the locale changes the formatters only.
   */
  readonly pseudo?: boolean;
};
