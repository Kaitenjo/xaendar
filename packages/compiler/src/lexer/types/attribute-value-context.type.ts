import type { Span } from '../../types/span.type';

/**
 * Where the value of an attribute is being written in the opening tag of an element, between its double quotes.
 */
export type AttributeValueContext = {
  /**
   * The tag name of the element.
   */
  readonly tagName: string;
  /**
   * The name of the attribute, as it is written.
   */
  readonly attribute: string;
  /**
   * The span of the text written so far between the quotes, empty when nothing is written yet: the ones of the attribute, or
   * the ones of the string of its expression (see `quote`).
   */
  readonly span: Span;
  /**
   * The selector of the directive or structural directive whose parentheses hold the attribute, `undefined` for an attribute
   * of the element itself.
   */
  readonly directive?: string;
  /**
   * The quote opening the string being written, when the value of the attribute of a directive is an expression that is this
   * string or chooses it (`to="{ admin() ? '/admin' : '/us|' }"`), `undefined` for a static value.
   */
  readonly quote?: '\'' | '"' | '`';
};
