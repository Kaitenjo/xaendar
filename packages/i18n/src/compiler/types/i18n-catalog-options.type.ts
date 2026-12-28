import type { I18nBuildModeOptions } from './i18n-build-mode-options.type';
import type { I18nRuntimeModeOptions } from './i18n-runtime-mode-options.type';

/**
 * The options of the extension of `@xaendar/i18n` for a compilation (`CompileOptions.extensionOptions['@xaendar/i18n']`,
 * the `i18n` option of the Vite plugin): the ones of a build in one locale, whose messages are written as the catalog of
 * the locale translates them, or, with `mode: 'runtime'`, the ones of a build holding every locale, whose messages follow
 * the `locale` signal.
 */
export type I18nCatalogOptions = I18nBuildModeOptions | I18nRuntimeModeOptions;
