import type { I18nRuntimeCatalogs, I18nRuntimeOptions } from './i18n-runtime-options.type';

/**
 * What the plugin keeps of a build holding every locale (the `i18n` option with `mode: 'runtime'`).
 */
export type I18nRuntimeState = {
  /**
   * The option, as given.
   */
  readonly options: I18nRuntimeOptions;
  /**
   * The source locale, in its canonical form.
   */
  readonly sourceLocale: string;
  /**
   * Every locale, the source one first, in its canonical form.
   */
  readonly locales: readonly string[];
  /**
   * Compiles a catalog into what the browser reads (`compileCatalog` of `@xaendar/i18n/compiler` of the project).
   *
   * @param catalog - The translations by id of message.
   * @param names - The names of the messages, {@link nameMessages}.
   * @returns The compiled catalog, plain JSON.
   * @throws If a translation is not written in the format of the catalogs.
   */
  readonly compile: (catalog: Readonly<Record<string, string>>, names: Readonly<Record<string, string>>) => unknown;
  /**
   * Gives each message the short name the code and the compiled catalogs call it by (`nameMessages` of the same module).
   *
   * @param catalogs - The translations of each locale.
   * @returns The names, by id of message.
   */
  readonly nameMessages: (catalogs: I18nRuntimeCatalogs) => Readonly<Record<string, string>>;
  /**
   * The compiled catalog of each locale but the source one, as JSON. Another map each time the catalogs are read.
   */
  catalogs: ReadonlyMap<string, string>;
  /**
   * The path each locale is served from (`/it/`), by locale, the source one included; `undefined` when the URLs do not tell the
   * locale, and until the configuration of Vite is resolved.
   */
  bases?: Readonly<Record<string, string>>;
  /**
   * The absolute paths of the catalogs, with forward slashes.
   */
  readonly files: ReadonlySet<string>;
  /**
   * The modules of the project holding a message of the code (`msg`), which the catalogs are checked against.
   */
  readonly messageModules: Set<string>;
};
