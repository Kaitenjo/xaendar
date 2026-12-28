/**
 * The module an application holding every locale gives `startI18n` of `@xaendar/i18n`: its default export is the
 * `I18nCatalogs` of the project, the locales with the import of the catalog of each.
 */
export const I18N_MODULE = 'virtual:xaendar-i18n';

/**
 * The resolved id of {@link I18N_MODULE}.
 */
export const RESOLVED_I18N_MODULE = `\0${I18N_MODULE}`;

/**
 * Prefix of the specifier of the module of the catalog of a locale, followed by its tag: the last part names the chunk the
 * build writes (`messages-it`).
 */
export const CATALOG_MODULE_PREFIX = `${I18N_MODULE}/messages-`;

/**
 * Prefix of the resolved id of the module of a catalog.
 */
export const RESOLVED_CATALOG_MODULE_PREFIX = `\0${CATALOG_MODULE_PREFIX}`;
