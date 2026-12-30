import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import type { RuleServices } from '../../types/rule-services.type';
import { getXaendarImport, isFunction } from '../reactive-functions/reactive-functions.utils';
import { getPropertyName } from '../signal-types/signal-types.utils';

/**
 * The methods of the collections calling the function they are given before they return.
 */
const SYNCHRONOUS_METHODS: ReadonlySet<string | undefined> = new Set([
  'every', 'filter', 'find', 'findIndex', 'findLast', 'findLastIndex', 'flatMap', 'forEach', 'map', 'reduce', 'reduceRight', 'some', 'sort', 'toSorted'
]);

/**
 * Tells how a function written in place runs with respect to the code around it.
 *
 * @param fn - The function.
 * @param services - The source and the types.
 * @returns `'tracked'` when it runs at once as the code around it (called in place, or by a method of an array),
 *   `'untracked'` when it does with its reads left out (`untracked`), `undefined` when it runs later, as the body of a
 *   generator does, or nothing tells it.
 */
export function getSynchronousRun(fn: TSESTree.Node, services: RuleServices): 'tracked' | 'untracked' | undefined {
  const call = fn.parent;
  if (!isFunction(fn) || fn.generator || call?.type !== AST_NODE_TYPES.CallExpression) {
    return undefined;
  }

  const { callee } = call;
  if (callee === fn || callee.type === AST_NODE_TYPES.MemberExpression && SYNCHRONOUS_METHODS.has(getPropertyName(callee))) {
    return 'tracked';
  }

  return getXaendarImport(callee, services) === 'untracked' ? 'untracked' : undefined;
}

/**
 * Visits the nodes a piece of code runs at once, in the order they are written: the functions it holds are entered only
 * when they are called on the spot. A listener, a callback of a timer or a method of a class runs later, and is left out.
 *
 * @param root - The code: the body of a function, the value of a field.
 * @param services - The source and the types.
 * @param visitor - Called with each node, and whether the reads of the signals are tracked there.
 */
export function visitSynchronousCode(root: TSESTree.Node, services: RuleServices, visitor: (node: TSESTree.Node, tracked: boolean) => void): void {
  visit(root, true);

  /**
   * Visits a node and the ones it holds.
   *
   * @param node - The node.
   * @param tracked - Whether the reads are tracked there.
   */
  function visit(node: TSESTree.Node, tracked: boolean): void {
    visitor(node, tracked);
    let inner = tracked;
    if (isFunction(node)) {
      const run = getSynchronousRun(node, services);
      if (!run) {
        return;
      }

      inner = tracked && run === 'tracked';
    } else if (node.type === AST_NODE_TYPES.FunctionDeclaration || node.type === AST_NODE_TYPES.ClassBody) {
      return;
    }

    const keys = services.sourceCode.visitorKeys[node.type]!;
    for (let i = 0; i < keys.length; i++) {
      const child = (node as unknown as Record<string, TSESTree.Node | readonly (TSESTree.Node | null)[] | null | undefined>)[keys[i]];
      if (Array.isArray(child)) {
        (child as readonly (TSESTree.Node | null)[]).forEach(item => item && visit(item, inner));
      } else if (child) {
        visit(child as TSESTree.Node, inner);
      }
    }
  }
}
