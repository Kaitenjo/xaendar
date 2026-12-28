import type { ExtensionExpression } from './extension-expression.type';
import type { ExtensionScope } from './extension-scope.type';

/**
 * What a node of an extension holds, as the stages of the compiler walking a template read it (see `getNodeScopes`): the
 * expressions it evaluates where it is, and the scopes it opens.
 */
export type ExtensionNodeParts = {
  /**
   * The expressions evaluated where the node is, in the scope enclosing it.
   */
  expressions: readonly ExtensionExpression[];
  /**
   * The scopes the node opens, in the order they render.
   */
  scopes: readonly ExtensionScope[];
};
