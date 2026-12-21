import type { Expression } from 'typescript';
import type { Span } from '../../../types/span.type';

/**
 * A parameter of a block of an extension, an expression of the template: the parameters are the parts of what is written
 * between the parentheses of the keyword, split at its top-level commas.
 */
export type ExtensionParameter = {
  /**
   * The parameter as written, without the whitespace around it.
   */
  text: string;
  /**
   * The parameter as an expression.
   */
  expression: Expression;
  /**
   * Where it is written in the template.
   */
  span: Span;
};
