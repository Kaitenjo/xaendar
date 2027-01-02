import { findCompilerExtensionEntry, importExtensionModule } from '@xaendar/compiler';
import { relative } from 'node:path';
import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { I18nRuntimeCatalogs, I18nRuntimeOptions } from '../../types/i18n-runtime-options.type';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toBasePath } from '../locale-build/locale-build.utils';
import { resolvePosixPath, toPosixPath } from '../path/path.utils';

/**
 * What the module of the compiler extension of `@xaendar/i18n` exports for a build holding every locale.
 */
type CatalogCompiler = {
  /**
   * Compiles a catalog.
   */
  readonly compileCatalog: I18nRuntimeState['compile'];
  /**
   * Names the messages.
   */
  readonly nameMessages: I18nRuntimeState['nameMessages'];
};

/**
 * Prepares a build holding every locale: finds what compiles the catalogs in the `@xaendar/i18n` of the project, reads and
 * compiles them, and gives the compiler extension its options, the same catalogs the application loads, since the code of a
 * message depends on what each language does of its elements.
 *
 * @param state - The shared plugin state, whose `i18nRuntime` and `extensionOptions` are set.
 * @param options - The `i18n` option of the plugin.
 * @param dir - The folder `@xaendar/i18n` is found from.
 * @throws A {@link XaendarPluginError} when a locale is no language tag, the package compiles no catalog, or a catalog cannot
 *   be read or compiled, naming its files.
 */
export async function startI18nRuntime(state: Pick<XaendarPluginState, 'extensionOptions' | 'i18nRuntime'>, options: I18nRuntimeOptions, dir: string): Promise<void> {
  const sourceLocale = toTag(options.sourceLocale);
  const { compileCatalog, nameMessages } = await loadCatalogCompiler(dir);
  const catalogs = readCatalogs(options);
  const files = Object.values(options.files ?? {}).flat().map(file => resolvePosixPath(file));
  const runtime: I18nRuntimeState = { options, sourceLocale, locales: [sourceLocale, ...Object.keys(catalogs)], compile: compileCatalog, nameMessages, catalogs: new Map(), files: new Set(files), messageModules: new Set() };
  applyCatalogs(state, runtime, catalogs);
  state.i18nRuntime = runtime;
}

/**
 * Reads the catalogs again, once a file of one changed in the dev server.
 *
 * @param state - The shared plugin state, whose `extensionOptions` and catalogs are set.
 * @param runtime - The locales.
 * @throws A {@link XaendarPluginError} when a catalog cannot be read or compiled: the ones read before stay.
 */
export function reloadCatalogs(state: Pick<XaendarPluginState, 'extensionOptions'>, runtime: I18nRuntimeState): void {
  applyCatalogs(state, runtime, readCatalogs(runtime.options));
}

/**
 * Gives the path each locale is served from: the `base` of Vite followed by its tag.
 *
 * @param locales - The locales.
 * @param base - The `base` of the resolved configuration of Vite.
 * @returns The paths, by locale.
 * @throws A {@link XaendarPluginError} for a relative `base`, which names no path to put a locale in.
 */
export function toLocaleBases(locales: readonly string[], base: string): Readonly<Record<string, string>> {
  if (!base.startsWith('/') && !/^https?:\/\//.test(base)) {
    throw new XaendarPluginError(`The base of the project, "${base}", is relative: each language is served below its own path, give base of vite.config.ts a path (/) or a URL, or set "url": "none" in the i18n section of xaendar.json`);
  }

  const path = toBasePath(base);
  return Object.fromEntries(locales.map(locale => [locale, `${path}${locale}/`]));
}

/**
 * Finds the locale of a path of the application, whose URLs tell it.
 *
 * @param bases - The path each locale is served from.
 * @param pathname - The path, still encoded.
 * @returns The locale, `undefined` for a path below none.
 */
export function findPathLocale(bases: Readonly<Record<string, string>>, pathname: string): string | undefined {
  return Object.keys(bases).find(locale => pathname.startsWith(bases[locale]));
}

/**
 * Compiles the catalogs, then gives them to the application and to the compiler extension, with the names both call the messages
 * by: nothing changes when one fails.
 *
 * @param state - The shared plugin state.
 * @param runtime - The locales.
 * @param catalogs - The catalogs, by canonical tag.
 * @throws A {@link XaendarPluginError} naming the files of the catalog that cannot be compiled.
 */
function applyCatalogs(state: Pick<XaendarPluginState, 'extensionOptions'>, runtime: I18nRuntimeState, catalogs: I18nRuntimeCatalogs): void {
  const { options, sourceLocale, compile, nameMessages } = runtime;
  const names = nameMessages(catalogs);
  const compiled = new Map<string, string>();
  for (const locale of Object.keys(catalogs)) {
    try {
      compiled.set(locale, JSON.stringify(compile(catalogs[locale], names)));
    } catch (error) {
      throw new XaendarPluginError(`Cannot read ${describeCatalog(options, locale)}: ${(error as Error).message}`, { cause: error });
    }
  }

  runtime.catalogs = compiled;
  state.extensionOptions = { ...state.extensionOptions, [I18N_EXTENSION_NAME]: { mode: 'runtime', sourceLocale, catalogs, names, missing: options.missing, ...(options.pseudo && { pseudo: true }) } };
}

/**
 * Reads the catalogs of the option, by the canonical tag of their locale.
 *
 * @param options - The option.
 * @returns The catalogs.
 * @throws A {@link XaendarPluginError} for a key that is no language tag, with the message of the function reading them when it
 *   throws.
 */
function readCatalogs({ catalogs = {} }: I18nRuntimeOptions): I18nRuntimeCatalogs {
  let read: I18nRuntimeCatalogs;
  try {
    read = typeof catalogs === 'function' ? catalogs() : catalogs;
  } catch (error) {
    throw new XaendarPluginError((error as Error).message, { cause: error });
  }

  return Object.fromEntries(Object.entries(read).map(([locale, catalog]) => [toTag(locale), catalog]));
}

/**
 * Names the catalog of a locale in an error.
 *
 * @param options - The option.
 * @param locale - The canonical tag of the locale.
 * @returns Its files, from the working directory, else its locale.
 */
function describeCatalog({ files = {} }: I18nRuntimeOptions, locale: string): string {
  const tag = Object.keys(files).find(key => toTag(key) === locale);
  return tag === undefined ? `the catalog of ${locale}` : files[tag].map(file => toPosixPath(relative(process.cwd(), file))).join(', ');
}

/**
 * Writes the tag of a locale in its canonical form (`pt-br` is `pt-BR`).
 *
 * @param locale - The tag.
 * @returns The canonical tag.
 * @throws A {@link XaendarPluginError} when it is no language tag.
 */
function toTag(locale: string): string {
  try {
    const [tag] = Intl.getCanonicalLocales(locale);
    return tag;
  } catch (error) {
    throw new XaendarPluginError(`The i18n option of the plugin has the locale "${locale}", which is not a language tag (a BCP 47 tag, such as "it" or "pt-BR")`, { cause: error });
  }
}

/**
 * Loads what compiles the catalogs, `compileCatalog` and `nameMessages` of `@xaendar/i18n/compiler`, from the module of the
 * compiler extension of the project, so that the application reads what its own version of the package writes.
 *
 * @param dir - The folder of the project.
 * @returns The functions.
 * @throws A {@link XaendarPluginError} when the package is not installed, or does not export them.
 */
async function loadCatalogCompiler(dir: string): Promise<CatalogCompiler> {
  const entry = findCompilerExtensionEntry(dir, I18N_EXTENSION_NAME);
  const module = entry && await importExtensionModule(entry, dir) as Partial<CatalogCompiler>;
  if (!module?.compileCatalog || !module.nameMessages) {
    throw new XaendarPluginError(`The package ${I18N_EXTENSION_NAME} of the project${entry ? `, ${entry.file},` : ''} compiles no catalog, which the mode "runtime" of the i18n section of xaendar.json needs: update it with the other packages of Xaendar, \`npx @xaendar/cli@latest update\``);
  }

  return { compileCatalog: module.compileCatalog, nameMessages: module.nameMessages };
}
