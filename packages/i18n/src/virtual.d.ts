/**
 * The languages of an application holding them all in one bundle, as the plugin of `@xaendar/build-tools` writes them from the
 * `i18n` section of its `xaendar.json` (`"mode": "runtime"`): what `startI18n` is given.
 *
 * N.B. This file has no import nor export of its own, or the module would be an augmentation, which nothing declares:
 * the entry of the package references it, so that an application importing `@xaendar/i18n` knows the module.
 */
declare module 'virtual:xaendar-i18n' {
  /**
   * The languages, with the import of the catalog of each and the path each is served from.
   */
  const catalogs: import('@xaendar/i18n').I18nCatalogs;
  export default catalogs;
}
