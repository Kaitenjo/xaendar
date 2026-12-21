import type { I18nMarker } from './i18n-marker.type';

/**
 * The marker of an attribute: `<button i18n.title="…" title="Close">` marks the message that is the static value of
 * `title`.
 */
export type I18nAttributeMarker = I18nMarker & {
  /**
   * The name of the attribute marked, as the `i18n.` attribute writes it (`title` of `i18n.title`).
   */
  readonly attribute: string;
};
