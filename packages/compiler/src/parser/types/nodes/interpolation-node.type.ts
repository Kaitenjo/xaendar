import { Expression } from 'typescript';
import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import { ASTNodeType } from '../node.enum';
import type { CastNode } from './cast-node.type';

/**
 * AST node representing an inline interpolation binding `{ expression }` or `` {`literal`} ``.
 */
export type InterpolationNode = ASTNodeWithSpan<{
  /**
   * Discriminant identifying this node as an interpolation.
   */
  type: ASTNodeType.Interpolation
  /**
   * The interpolated JavaScript expression string.
   */
  expression: Expression;
  /**
   * The type the whole expression is cast to, e.g. `string` in `{ value() as string }`, if any.
   */
  cast?: CastNode;
  /**
   * Set by an extension on the interpolation it puts in place of the static text of an attribute, whose value is a text
   * too (see `createRuntimeCall`): an input an attribute writes (`@Attribute`) takes it through that attribute, whose text
   * the component converts, as it takes the text of a template. Left out for any other interpolation, whose value an
   * input takes as it is.
   */
  replacesText?: true;
  /**
   * Set by an extension on such an interpolation when it checked, while building, every text the expression can give: a URL
   * is then written as the static text of the template is, not checked again by the runtime, which would refuse the origins
   * the template itself may load a resource from (see `getUrlCheck`). Never for a text the application gives.
   */
  checkedUrl?: true;
}>
