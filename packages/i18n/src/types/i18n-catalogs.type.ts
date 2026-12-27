import type { CompiledCatalog } from './compiled-catalog.type';

/**
 * The locales of an application holding every language in one bundle, and how the catalog of each is loaded: what
 * `startI18n` is given. The plugin of `@xaendar/build-tools` writes it from the `i18n` section of `xaendar.json`, with
 * `"mode": "runtime"`, as the default export of the module `virtual:xaendar-i18n`.
 */
export type I18nCatalogs = {
  /**
   * The locale the messages are written in, a BCP 47 tag in its canonical case: its texts are in the code, so it needs no
   * catalog, and it is the locale of a page that asks for none of the others.
   */
  readonly sourceLocale: string;
  /**
   * The other locales, by their tag in its canonical case, each with the function loading its catalog: a dynamic import, so
   * that a page downloads only the catalog it shows. The build checked the URLs of the ones it knows, which the page writes
   * unchecked: a catalog the application loads from elsewhere is trusted as its code is. `startI18n` keeps the object each
   * function gives, its prototype taken off.
   */
  readonly locales: Readonly<Record<string, () => Promise<{ readonly default: CompiledCatalog }>>>;
  /**
   * The path each locale is served from (`/it/`), by its tag, the source one included, when the first segment of the path of
   * a page tells its locale (`"url": "prefix"`): what `withBases()` of `@xaendar/router` is given. `undefined` when the URLs
   * are the same for every locale. `startI18n` does not read it.
   */
  readonly bases?: Readonly<Record<string, string>>;
};
