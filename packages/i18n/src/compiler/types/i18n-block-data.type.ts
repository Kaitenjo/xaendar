import type { I18nMarker } from './i18n-marker.type';

/**
 * What the extension keeps on a `@plural` or a `@select` (`ExtensionNode.data`).
 */
export type I18nBlockData = {
  /**
   * The i18n value the block gives as its second parameter, `@plural (count, 'meaning|description@@id')`: `undefined`
   * when it writes none.
   */
  readonly marker?: I18nMarker;
};
