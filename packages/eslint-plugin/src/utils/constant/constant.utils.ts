import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { unwrap } from '../signal-types/signal-types.utils';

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

/**
 * Gives the expression a value comes from, through the constants holding it and the assertions of TypeScript.
 *
 * @param node - The expression of the value.
 * @param services - The source and the types.
 * @returns The first expression that is no constant; one of them when they name one another.
 */
export function resolveConstant(node: TSESTree.Node, services: RuleServices): TSESTree.Node {
  const followed: Set<TSESTree.Node> = new Set();
  let value = unwrap(node);
  for (let held = getConstantValue(value, services); held && !followed.has(held); held = getConstantValue(value, services)) {
    followed.add(held);
    value = unwrap(held);
  }

  return value;
}
