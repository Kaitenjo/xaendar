import type { CompiledCatalog } from './compiled-catalog.type';

/**
 * The locales of an application holding every language in one bundle, and how the catalog of each is loaded: what
 * `startI18n` is given.
 */
export type I18nCatalogs = {
  /**
   * The locale the messages are written in, a BCP 47 tag in its canonical case: its texts are in the code, so it needs no
   * catalog, and it is the locale of a page that asks for none of the others.
   */
  readonly sourceLocale: string;
  /**
   * The other locales, by their tag in its canonical case, each with the function loading its catalog: a dynamic import, so
   * that a page downloads only the catalog it shows.
   */
  readonly locales: Readonly<Record<string, () => Promise<{ readonly default: CompiledCatalog }>>>;
};
