import type { Span } from '@xaendar/compiler/extension';
import type { I18nPlaceholder } from './i18n-placeholder.type';

/**
 * A message a template marks with `i18n` or `i18n.<attribute>` (see `extractMessages`).
 */
export type I18nMessage = {
  /**
   * The id of the message in the catalogs: the one the marker names (`@@id`), else the digest of its meaning and its
   * text, which does not hold the description.
   */
  readonly id: string;
  /**
   * What the message is: the content of an element (`text`), or the value of one of its attributes (`attribute`).
   */
  readonly kind: 'text' | 'attribute';
  /**
   * The name of the attribute, as `i18n.<attribute>` writes it, for a message of kind `attribute`.
   */
  readonly attribute?: string;
  /**
   * The text of the message, in the format of the catalogs: the source text of the template with its whitespace
   * collapsed and trimmed, the characters `\`, `{`, `}` and `<` escaped with a `\`, each interpolation written
   * `{name}` and each nested element `<N>…</N>` (`<N/>` when it holds no content), as the placeholders list them.
   */
  readonly text: string;
  /**
   * The meaning the marker gives the message, if any: it enters the id.
   */
  readonly meaning?: string;
  /**
   * The description the marker gives the message for the translators, if any: it does not enter the id.
   */
  readonly description?: string;
  /**
   * Whether the marker names the id (`@@id`) instead of leaving it to the digest of the text.
   */
  readonly explicitId: boolean;
  /**
   * The interpolations and the nested elements of the text, in the order they first appear.
   */
  readonly placeholders: readonly I18nPlaceholder[];
  /**
   * Span of the attribute marking the message.
   */
  readonly span: Span;
};
