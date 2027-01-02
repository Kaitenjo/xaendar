import type { Span } from '@xaendar/compiler/extension';
import type { I18nPlaceholder } from './i18n-placeholder.type';

/**
 * A message a template marks with `i18n` or `i18n.<attribute>`, or writes as a `@plural` or a `@select` (see
 * `extractMessages`), or a module writes with `msg` or `msgPlural` (see `extractCodeMessages`).
 */
export type I18nMessage = {
  /**
   * The id of the message in the catalogs: the one the marker names (`@@id`), else the digest of its meaning and its
   * text, which does not hold the description.
   */
  readonly id: string;
  /**
   * What the message is: the content of an element (`text`), the value of one of its attributes (`attribute`), or a
   * `@plural` (`plural`) or a `@select` (`select`), whose text is written in ICU MessageFormat, or the text a module writes
   * with `msg` (`code`); a `msgPlural` is a `plural` too.
   */
  readonly kind: 'text' | 'attribute' | 'plural' | 'select' | 'code';
  /**
   * The name of the attribute, as `i18n.<attribute>` writes it, for a message of kind `attribute`.
   */
  readonly attribute?: string;
  /**
   * The text of the message, in the format of the catalogs: the source text of the template with its whitespace
   * collapsed and trimmed (the one of a `<pre>` or a `<textarea>`, and the text of a `msg`, as they are written, whitespace
   * included), the characters `\`, `{`, `}` and `<` escaped with a `\`, each interpolation written `{name}` and each nested element `<N>…</N>` (`<N/>` when it holds no content), as the placeholders list them. The one of
   * a `@plural` or a `@select` is a single ICU message, `{count, plural, =0 {…} one {…} other {…}}`: each branch is written
   * as the text of a message, the selector is an interpolation named after its expression and listed first.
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
   * The interpolations and the nested elements of the text, in the order they first appear (a message of code has no element).
   */
  readonly placeholders: readonly I18nPlaceholder[];
  /**
   * Span of the attribute marking the message: of the second parameter of a `@plural` or a `@select` that gives its i18n
   * value, else of the start of the block up to its selector. For a message of code, the one of the expression in
   * the code of its module, the tag and its template or the call of `msgPlural`.
   */
  readonly span: Span;
};
