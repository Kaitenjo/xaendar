import type { I18nMode } from '../../../../types/i18n-mode.type';
import type { XaendarI18nConfig } from '../../../../types/xaendar-i18n-config.type';

/**
 * The language the messages of a new project with `i18n` are written in.
 */
export const NEW_SOURCE_LOCALE = 'en';

/**
 * The language a new project with `i18n` is translated into, and its catalog.
 */
export const NEW_TRANSLATION = { locale: 'it', catalog: 'locale/messages.it.json' } as const;

/**
 * The `i18n` section of the `xaendar.json` of a new project (`xd new --i18n`): the messages in English, translated into
 * Italian, whose catalog the project holds, empty.
 *
 * In the mode `runtime` it says so, with the languages told by the path of the page in a project with a router, whose
 * routes are the same below each, and sharing the URLs in one without.
 *
 * @param mode - How the project speaks its languages: one build for each, or one holding them all.
 * @param routed - Whether the project has a router.
 * @returns The section.
 */
export function newI18nConfig(mode: I18nMode, routed: boolean): XaendarI18nConfig {
  const config = { sourceLocale: NEW_SOURCE_LOCALE, locales: { [NEW_TRANSLATION.locale]: NEW_TRANSLATION.catalog } };
  return mode === 'runtime' ? { mode, url: routed ? 'prefix' : 'none', ...config } : config;
}
