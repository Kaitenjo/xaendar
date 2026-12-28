import type { I18nAttributeMarker } from './i18n-attribute-marker.type';
import type { I18nMarker } from './i18n-marker.type';

/**
 * What the extension of `@xaendar/i18n` keeps on an element that holds a marker (`ElementNode.extensions`): the `i18n`
 * and `i18n.<attribute>` attributes are not among the attributes of the element, which marks messages and is not written
 * into the DOM.
 */
export type I18nElementData = {
  /**
   * The marker of the message the content of the element is, `<h1 i18n="meaning|description@@id">`: its text and its
   * interpolations, and the elements nested in it. `undefined` when the element has no `i18n` attribute.
   */
  readonly i18n?: I18nMarker;
  /**
   * The markers of the messages the attributes of the element are, in the order they are written. `undefined` when no
   * attribute is marked.
   */
  readonly i18nAttributes?: readonly I18nAttributeMarker[];
};
