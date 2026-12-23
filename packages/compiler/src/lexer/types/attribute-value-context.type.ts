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
   * The span of the text written so far between the quotes, empty when nothing is written yet.
   */
  readonly span: Span;
};
