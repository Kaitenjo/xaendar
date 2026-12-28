import type { I18nMarker } from './i18n-marker.type';

/**
 * What the extension keeps on a `@plural` or a `@select` (`ExtensionNode.data`).
 */
export type I18nBlockData = {
  /**
   * The i18n value the block gives as its second parameter, `@plural (count, 'meaning|description@@id')`: `undefined`
   * when the block writes none.
   */
  readonly marker?: I18nMarker;
  /**
   * The locale a compilation with a catalog gives the block (see `I18nCatalogOptions`), which the code selecting the plural
   * category of a number names (`pluralCategory(value, { locale })`) instead of reading the `locale` signal: the block of a
   * build for a locale is that locale's whatever the page does. Set by the transform, never by the parser.
   */
  readonly locale?: string;
};
