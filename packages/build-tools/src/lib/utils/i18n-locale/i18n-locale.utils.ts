import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import type { I18nBuildOptions } from '../../types/i18n-build-options.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { resolvePosixPath } from '../path/path.utils';

/**
 * Prepares a build in one locale: reads its catalog and gives it to the compiler extension with the other options, and, when
 * the option names the files of the catalog, what the dev server follows.
 *
 * @param i18n - The `i18n` option of the plugin.
 * @returns The part of the state of the plugin it sets.
 * @throws What the function reading the catalog throws.
 */
export function createLocaleState(i18n: I18nBuildOptions): Pick<XaendarPluginState, 'i18n' | 'i18nLocale' | 'extensionOptions'> {
  return {
    i18n,
    i18nLocale: i18n.files && { files: new Set(i18n.files.map(file => resolvePosixPath(file))), messageModules: new Set() },
    extensionOptions: toExtensionOptions(i18n)
  };
}

/**
 * Reads the catalog of a build in one locale again, once one of its files changed in the dev server.
 *
 * @param state - The shared plugin state, whose `extensionOptions` are set.
 * @throws What the function reading the catalog throws: the one read before stays.
 */
export function reloadLocaleCatalog(state: Pick<XaendarPluginState, 'i18n' | 'extensionOptions'>): void {
  state.extensionOptions = toExtensionOptions(state.i18n!);
}

/**
 * Gives the options of the compiler extension of `@xaendar/i18n` for a build in one locale, the catalog read.
 *
 * @param i18n - The `i18n` option of the plugin.
 * @returns The options, by the name of the extension.
 */
function toExtensionOptions({ locale, catalog, missing, pseudo }: I18nBuildOptions): Readonly<Record<string, unknown>> {
  return { [I18N_EXTENSION_NAME]: { locale, ...(catalog && { catalog: typeof catalog === 'function' ? catalog() : catalog }), ...(missing && { missing }), ...(pseudo && { pseudo }) } };
}
