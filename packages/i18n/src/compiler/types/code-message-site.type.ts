import type { Span } from '@xaendar/compiler/extension';
import type { CodeExpression } from './code-expression.type';
import type { I18nMessage } from './i18n-message.type';

/**
 * A message of code with where it is and what its interpolations are (see `findCodeMessages`).
 */
export type CodeMessageSite = {
  /**
   * The message, as `extractCodeMessages` gives it.
   */
  readonly message: I18nMessage;
  /**
   * The expression ``msg`…` `` or ``msg({…})`…` ``, from its tag to the end of its template literal: what a translation replaces.
   */
  readonly span: Span;
  /**
   * The interpolations of the template literal, in the order they are written and evaluated, the same expression written
   * twice listed twice.
   */
  readonly expressions: readonly CodeExpression[];
  /**
   * Whether the expression is the first thing a statement writes (an expression statement, ``msg`…`.trim();``): what replaces
   * it starts with a backtick or a parenthesis, which would go on the statement before it when this one ends without `;`.
   */
  readonly startsStatement: boolean;
};
