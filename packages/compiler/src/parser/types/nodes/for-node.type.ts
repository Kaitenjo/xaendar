import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import { ASTNode } from '../ast.type';
import { ForExpression } from '../for-expression.type';
import { ASTNodeType } from '../node.enum';
import type { EmptyNode } from './empty-node.type';

/**
 * AST node representing an `@for` iteration directive.
 */
export type ForNode = ASTNodeWithSpan<ForExpression & {
  /**
   * Discriminant identifying this node as a for loop.
   */
  type: ASTNodeType.For;
  /**
   * Child nodes rendered for each iteration.
   */
  children: ASTNode[];
  /**
   * The `@empty` following the block, rendered while there are no items, `null` without one.
   */
  empty: EmptyNode | null;
  /**
   * Whether the block declares its item only, as the one an extension writes around content of the template, whose
   * `$index` is the one of the `@for` holding it. Never set by the parser.
   */
  itemOnly?: true;
}>
