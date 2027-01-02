import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import type { RuleServices } from '../../types/rule-services.type';

/**
 * Gives the value of the constant an expression names, `const list = items()`.
 *
 * @param node - The expression.
 * @param services - The source and the types.
 * @returns The value, `undefined` for a `let`, a constant taken from a pattern, a parameter, or any other expression.
 */
export function getConstantValue(node: TSESTree.Node, { sourceCode }: RuleServices): TSESTree.Expression | undefined {
  const definition = node.type === AST_NODE_TYPES.Identifier ? findVariable(sourceCode.getScope(node), node)?.defs[0]?.node : undefined;
  return definition?.type === AST_NODE_TYPES.VariableDeclarator && definition.parent.kind === 'const' && definition.id.type === AST_NODE_TYPES.Identifier ? definition.init ?? undefined : undefined;
}
