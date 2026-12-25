import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import type { Type } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import type { SignalWrite } from '../../types/signal-write.type';

/**
 * Gives the types a value may have.
 *
 * @param type - The type of the value.
 * @returns The constituents of a union, the type itself otherwise.
 */
export function getConstituents(type: Type): readonly Type[] {
  return type.isUnion() ? type.types : [type];
}

/**
 * Tells whether a type is the one of a signal of Xaendar: the function giving its value, which has the `get` of the TC39
 * signals too. The shape tells it, so that the signals of every package (inputs, models, queries, resources) are found
 * without a list of their names.
 *
 * @param type - The type.
 * @returns `true` for a signal.
 */
export function isSignalType(type: Type): boolean {
  return type.getCallSignatures().length > 0 && type.getProperty('get') !== undefined;
}

/**
 * Tells whether an expression gives a signal, whatever else it may give.
 *
 * @param node - The expression.
 * @param services - The source and the types.
 * @returns `true` when one of the types of the expression is a signal.
 */
export function isSignal(node: TSESTree.Node, services: RuleServices): boolean {
  return getConstituents(services.types.getTypeAtLocation(node)).some(isSignalType);
}

/**
 * Removes what does not change the value of an expression: the assertions of TypeScript and the optional chain.
 *
 * @param node - The expression.
 * @returns The expression inside.
 */
export function unwrap(node: TSESTree.Node): TSESTree.Node {
  switch (node.type) {
    case AST_NODE_TYPES.TSNonNullExpression:
    case AST_NODE_TYPES.TSAsExpression:
    case AST_NODE_TYPES.TSSatisfiesExpression:
    case AST_NODE_TYPES.ChainExpression:
      return unwrap(node.expression);
    default:
      return node;
  }
}

/**
 * Gives the signal a node reads, `count()` or `count.get()`.
 *
 * @param node - The node.
 * @param services - The source and the types.
 * @returns The expression of the signal, `undefined` when the node reads none.
 */
export function getRead(node: TSESTree.Node, services: RuleServices): TSESTree.Expression | undefined {
  if (node.type !== AST_NODE_TYPES.CallExpression || node.arguments.length) {
    return undefined;
  }

  const { callee } = node;
  if (callee.type === AST_NODE_TYPES.MemberExpression && getPropertyName(callee) === 'get' && isSignal(callee.object, services)) {
    return callee.object;
  }

  return isSignal(callee, services) ? callee : undefined;
}

/**
 * Gives the signal a node writes, `count.set(1)` or `count.update(value => value + 1)`.
 *
 * @param node - The node.
 * @param services - The source and the types.
 * @returns The signal and the method writing it, `undefined` when the node writes none.
 */
export function getWrite(node: TSESTree.Node, services: RuleServices): SignalWrite | undefined {
  if (node.type !== AST_NODE_TYPES.CallExpression || node.callee.type !== AST_NODE_TYPES.MemberExpression) {
    return undefined;
  }

  const { callee } = node;
  const method = getPropertyName(callee);
  return (method === 'set' || method === 'update') && isSignal(callee.object, services) ? { signal: callee.object, method } : undefined;
}

/**
 * Gives the name of the property a member expression reads.
 *
 * @param node - The member expression.
 * @returns The name, `undefined` for a private one or one computed at run time.
 */
export function getPropertyName(node: TSESTree.MemberExpression): string | undefined {
  if (!node.computed) {
    return node.property.type === AST_NODE_TYPES.Identifier ? node.property.name : undefined;
  }

  return node.property.type === AST_NODE_TYPES.Literal ? String(node.property.value) : undefined;
}

/**
 * Gives a text naming a signal, the same wherever the code names the same one: `this.count` for `this.count!` too.
 *
 * @param node - The expression of the signal.
 * @param services - The source and the types.
 * @returns The text, `undefined` when the expression may give another signal each time (`rows[index]`, `find(id)`).
 */
export function getSignalKey(node: TSESTree.Node, services: RuleServices): string | undefined {
  const inner = unwrap(node);
  switch (inner.type) {
    case AST_NODE_TYPES.Identifier:
      return inner.name;
    case AST_NODE_TYPES.ThisExpression:
      return 'this';
    case AST_NODE_TYPES.MemberExpression: {
      if (inner.computed) {
        return undefined;
      }

      const object = getSignalKey(inner.object, services);
      return object && `${object}.${services.sourceCode.getText(inner.property)}`;
    }
    default:
      return undefined;
  }
}
