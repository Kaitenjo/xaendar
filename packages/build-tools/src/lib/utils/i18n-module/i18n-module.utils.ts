import { CATALOG_MODULE_PREFIX, RESOLVED_CATALOG_MODULE_PREFIX, RESOLVED_I18N_MODULE } from '../../costants/i18n-module';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';

/**
 * Writes the code of a module of the locales of an application holding them all: the one the application imports
 * (`virtual:xaendar-i18n`), with a dynamic import for each locale but the source one, so that a page downloads only the
 * catalog it shows, and the base of each when the URLs tell it, or the one of a catalog.
 *
 * A catalog is written as a text for `JSON.parse`, which the browser reads faster than an object of the code, and which keeps
 * an id such as `__proto__`, a prototype in an object literal.
 *
 * @example
 * generateI18nModule('\0virtual:xaendar-i18n', runtime);
 * // export default { sourceLocale: "en", locales: { "it": () => import("virtual:xaendar-i18n/messages-it") }, bases: {"en":"/en/","it":"/it/"} };
 *
 * @param id - The resolved id of the module.
 * @param runtime - The locales and their catalogs.
 * @returns The code, `undefined` for another module.
 */
export function generateI18nModule(id: string, { sourceLocale, catalogs, bases }: Pick<I18nRuntimeState, 'sourceLocale' | 'catalogs' | 'bases'>): string | undefined {
  if (id === RESOLVED_I18N_MODULE) {
    const locales = [...catalogs.keys()].map(locale => `${JSON.stringify(locale)}: () => import(${JSON.stringify(CATALOG_MODULE_PREFIX + locale)})`);
    return `export default { sourceLocale: ${JSON.stringify(sourceLocale)}, locales: { ${locales.join(', ')} }, bases: ${bases ? JSON.stringify(bases) : 'undefined'} };\n`;
  }

  const catalog = id.startsWith(RESOLVED_CATALOG_MODULE_PREFIX) ? catalogs.get(id.slice(RESOLVED_CATALOG_MODULE_PREFIX.length)) : undefined;
  return catalog === undefined ? undefined : `export default JSON.parse(${JSON.stringify(catalog)});\n`;
}
