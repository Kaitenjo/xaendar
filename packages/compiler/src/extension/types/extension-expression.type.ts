import type { Expression } from 'typescript';
import type { Span } from '../../types/span.type';

/**
 * An expression a node of an extension reads, written in the template.
 */
export type ExtensionExpression = {
  /**
   * The expression.
   */
  expression: Expression;
  /**
   * Where it is written in the template.
   */
  span: Span;
};
