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
 * @returns The section.
 */
export function newI18nConfig(): XaendarI18nConfig {
  return { sourceLocale: NEW_SOURCE_LOCALE, locales: { [NEW_TRANSLATION.locale]: NEW_TRANSLATION.catalog } };
}
