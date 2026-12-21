import type { ASTNode } from '../../parser/types/ast.type';
import type { ExtensionExpression } from './extension-expression.type';
import type { ExtensionVariable } from './extension-variable.type';

/**
 * A scope a node of an extension opens: its nodes declare their element refs, their templates and their `@let` in it, and
 * it may declare variables of its own.
 */
export type ExtensionScope = {
  /**
   * The nodes of the scope.
   */
  nodes: readonly ASTNode[];
  /**
   * The variables the scope declares, which its nodes and its expressions read.
   */
  variables?: readonly ExtensionVariable[];
  /**
   * The expressions evaluated in the scope, i.e. reading its variables, besides the ones of its nodes.
   */
  expressions?: readonly ExtensionExpression[];
};
