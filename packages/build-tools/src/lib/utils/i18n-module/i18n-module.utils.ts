import { CATALOG_MODULE_PREFIX, RESOLVED_CATALOG_MODULE_PREFIX, RESOLVED_I18N_MODULE } from '../../costants/i18n-module';
import type { I18nRuntimeState } from '../../types/i18n-runtime-state.type';

/**
 * Makes the page load again when the dev server asks for it (a catalog changed, a dependency bundled late): the router takes a
 * reload the page asks for as a navigation, showing the route again with the modules of before, so its listener is not called
 * for that one. This one is registered first, since the application imports the module before it starts the router.
 */
const FULL_RELOAD = `if (import.meta.hot) {
  let reloading = false;
  import.meta.hot.on('vite:beforeFullReload', () => { reloading = true; });
  globalThis.navigation?.addEventListener('navigate', event => {
    if (reloading && event.navigationType === 'reload') {
      event.stopImmediatePropagation();
    }
  });
}
`;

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
 * @param dev - Whether the dev server serves the module to the browser, whose page it reloads.
 * @returns The code, `undefined` for another module.
 */
export function generateI18nModule(id: string, { sourceLocale, catalogs, bases }: Pick<I18nRuntimeState, 'sourceLocale' | 'catalogs' | 'bases'>, dev?: boolean): string | undefined {
  if (id === RESOLVED_I18N_MODULE) {
    const locales = [...catalogs.keys()].map(locale => `${JSON.stringify(locale)}: () => import(${JSON.stringify(CATALOG_MODULE_PREFIX + locale)})`);
    return `export default { sourceLocale: ${JSON.stringify(sourceLocale)}, locales: { ${locales.join(', ')} }, bases: ${bases ? JSON.stringify(bases) : 'undefined'} };\n${dev ? FULL_RELOAD : ''}`;
  }

  const catalog = id.startsWith(RESOLVED_CATALOG_MODULE_PREFIX) ? catalogs.get(id.slice(RESOLVED_CATALOG_MODULE_PREFIX.length)) : undefined;
  return catalog === undefined ? undefined : `export default JSON.parse(${JSON.stringify(catalog)});\n`;
}
