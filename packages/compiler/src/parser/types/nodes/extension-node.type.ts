import type { Dictionary } from '@xaendar/types';
import type { ASTNodeWithSpan } from '../ast-node-with-span.type';
import type { ASTNode } from '../ast.type';
import type { ASTNodeType } from '../node.enum';
import type { ExtensionBranchNode } from './extension-branch-node.type';
import type { ExtensionParameter } from './extension-parameter.type';

/**
 * A node of a compiler extension. Its `type` is the same for every extension, which the numeric enum of the compiler
 * (`ASTNodeType`) stays closed for: the extension and the kind tell which one it is, and name the functions of each stage
 * handling it.
 *
 * The generic parser fills `parameters`, `children` and `branches` for a block an extension declares; the parser function
 * of an extension may leave them empty and keep what it reads in `data`, telling the stages what it holds through
 * its `walk` function.
 */
export type ExtensionNode = ASTNodeWithSpan<{
  type: ASTNodeType.Extension;
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * What the node is for the extension, e.g. `plural`.
   */
  kind: string;
  /**
   * The parameters of the keyword of the block, in order.
   */
  parameters: ExtensionParameter[];
  /**
   * The content of the block.
   */
  children: ASTNode[];
  /**
   * The blocks following its content, in the order they are written.
   */
  branches: ExtensionBranchNode[];
  /**
   * What the node holds besides: free for the extension.
   */
  data: Dictionary<string, unknown>;
}>;
