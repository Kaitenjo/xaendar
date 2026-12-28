import type { Span } from '../../../types/span.type';
import type { ASTNode } from '../ast.type';
import type { ExtensionParameter } from './extension-parameter.type';

/**
 * A block following the content of a block of an extension, e.g. the `@other` of a `@plural`.
 */
export type ExtensionBranchNode = {
  /**
   * The kind of the branch, as its extension declares it.
   */
  kind: string;
  /**
   * The parameters between the parentheses of its keyword, none when it writes none.
   */
  parameters: ExtensionParameter[];
  /**
   * The content of the branch.
   */
  children: ASTNode[];
  /**
   * Where the branch is in the template, from its keyword to its closing brace.
   */
  span: Span;
};
