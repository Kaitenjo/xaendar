import type { Span } from '@xaendar/compiler/extension';

/**
 * What an `i18n` attribute (`<h1 i18n="meaning|description@@id">`) or an `i18n.<attribute>` one
 * (`<button i18n.title="description" title="Close">`) says about the message it marks: the value is
 * `meaning|description@@id`, each part optional, read by `parseI18nValue`.
 */
export type I18nMarker = {
  /**
   * The meaning of the message, the text before the first `|` of the value: the same text with another meaning is
   * another message, which a translation may write differently. `undefined` when the value writes none.
   */
  readonly meaning?: string;
  /**
   * The description of the message for the translators, the text after the first `|` of the value, or the whole text
   * before the id when it has no `|`. It does not enter the id of the message. `undefined` when the value writes none.
   */
  readonly description?: string;
  /**
   * The id the value names with `@@id` (letters, digits and `_.:-`), the id of the message instead of the digest of
   * its text. `undefined` when the value names none.
   */
  readonly id?: string;
  /**
   * Span of the attribute marking the message.
   */
  readonly span: Span;
};
