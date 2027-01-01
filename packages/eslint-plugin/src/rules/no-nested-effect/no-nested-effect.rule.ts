import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getXaendarImport, isEffect, isFunction } from '../../utils/reactive-functions/reactive-functions.utils';
import { getPropertyName } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * Reports an effect, or a `watch`, created by each run of another one and never stopped: the ones of the earlier runs go on
 * running beside the last. What is done with the function stopping it tells the code which does.
 */
export const noNestedEffect = createRule({
  name: 'no-nested-effect',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow an effect or a watch created in an effect that does not stop it' },
    messages: {
      nested: 'Each run creates another {{name}}, and the ones of the earlier runs still run. Read the signals in one effect, or create it in the callback of a watch and give what stops it to onCleanup.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return {
      CallExpression(call) {
        const isWatch = getXaendarImport(call.callee, services) === 'watch';
        const fn = isWatch || isEffect(call, services) ? call.arguments[isWatch ? 1 : 0] : undefined;
        if (!isFunction(fn)) {
          return;
        }

        visitSynchronousCode(fn.body, services, node => {
          if (node.type !== AST_NODE_TYPES.CallExpression) {
            return;
          }

          const name = isEffect(node, services) ? 'effect' : getXaendarImport(node.callee, services);
          if ((name === 'effect' || name === 'watch') && isDropped(node, fn)) {
            context.report({ node: node.callee, messageId: 'nested', data: { name } });
          }
        });
      }
    };
  }
});

/**
 * Tells whether nothing receives the value of an expression.
 *
 * @param node - The expression, in code the callback runs at once.
 * @param callback - The callback of the effect, whose result nobody reads.
 * @returns `true` when the value is lost.
 */
function isDropped(node: TSESTree.Node, callback: TSESTree.Node): boolean {
  const parent = node.parent!;
  switch (parent.type) {
    case AST_NODE_TYPES.ExpressionStatement:
      return true;
    case AST_NODE_TYPES.ChainExpression:
    case AST_NODE_TYPES.TSNonNullExpression:
    case AST_NODE_TYPES.UnaryExpression:
    case AST_NODE_TYPES.LogicalExpression:
    case AST_NODE_TYPES.ConditionalExpression:
      return isDropped(parent, callback);
    case AST_NODE_TYPES.ReturnStatement:
    case AST_NODE_TYPES.ArrowFunctionExpression:
      return isResultDropped(parent, callback);
    default:
      return false;
  }
}

/**
 * Tells whether nothing receives what a function run at once returns: the callback itself, the one of a `forEach`, or the one
 * of a call whose own value is lost (`untracked(() => …);`).
 *
 * @param node - The `return`, or the arrow function giving its expression.
 * @param callback - The callback of the effect.
 * @returns `true` when the value is lost.
 */
function isResultDropped(node: TSESTree.Node, callback: TSESTree.Node): boolean {
  let fn = node;
  while (!isFunction(fn)) {
    fn = fn.parent!;
  }

  if (fn === callback) {
    return true;
  }

  const call = fn.parent as TSESTree.CallExpression;
  return call.callee.type === AST_NODE_TYPES.MemberExpression && getPropertyName(call.callee) === 'forEach' || isDropped(call, callback);
}
