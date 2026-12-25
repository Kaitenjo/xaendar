import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getReactiveFunctions } from '../../utils/reactive-functions/reactive-functions.utils';
import { getRead, getSignalKey, getWrite, unwrap } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * Reports an effect adding to a signal it reads (`total.set(total() + price())`): it depends on the signal, so whoever
 * writes it makes the effect add once more, while its own write does not run it again. `update` reads the previous value
 * without depending on it.
 *
 * N.B. Deliberate: only a value built from the previous one is reported. Bringing a signal back into its limits
 * (`if (page() > last()) page.set(last())`, `Math.min(page(), last())`) must depend on it, and gives the same value again.
 */
export const noSelfWrite = createRule({
  name: 'no-self-write',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow an effect writing a signal with a value built from the one it reads' },
    messages: {
      selfWrite: 'The effect reads {{signal}} to write it: any other change of the signal runs the effect, which changes it once more, while its own write does not. Write it with {{signal}}.update(…), which reads the previous value without depending on it.',
      useUpdate: 'Write it with update().'
    },
    hasSuggestions: true,
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const { sourceCode } = context;
    const services: RuleServices = { sourceCode, types: getParserServices(context) };
    return {
      CallExpression(call) {
        getReactiveFunctions(call, services).forEach(({ fn, kind }) => kind === 'effect' && visitSynchronousCode(fn.body, services, (node, tracked) => {
          const write = tracked ? getWrite(node, services) : undefined;
          const key = write?.method === 'set' ? getSignalKey(write.signal, services) : undefined;
          const value = (node as TSESTree.CallExpression).arguments?.[0];
          if (key === undefined || !value) {
            return;
          }

          const reads = getPreviousValues(value, key, services);
          if (!reads.length) {
            return;
          }

          const signal = sourceCode.getText(write!.signal);
          context.report({
            node,
            messageId: 'selfWrite',
            data: { signal },
            suggest: [{
              messageId: 'useUpdate',
              fix(fixer) {
                const start = value.range[0];
                const text = reads.reduceRight((code, { range }) => `${code.slice(0, range[0] - start)}previous${code.slice(range[1] - start)}`, sourceCode.getText(value));
                return fixer.replaceText(node, `${signal}.update(previous => ${value.type === AST_NODE_TYPES.ObjectExpression ? `(${text})` : text})`);
              }
            }]
          });
        }));
      }
    };
  }
});

/**
 * Finds the reads of a signal a new value is built from: the ones an operator, a text, an array or an object takes. One
 * given to a function is left out, as the function may give the same value again.
 *
 * @param node - The new value.
 * @param key - The text naming the signal.
 * @param services - The source and the types.
 * @returns The reads, in the order they are written.
 */
function getPreviousValues(node: TSESTree.Node, key: string, services: RuleServices): readonly TSESTree.Node[] {
  const value = unwrap(node);
  switch (value.type) {
    case AST_NODE_TYPES.BinaryExpression:
      return [value.left, value.right].flatMap(part => getParts(part, key, services));
    case AST_NODE_TYPES.UnaryExpression:
      return getParts(value.argument, key, services);
    case AST_NODE_TYPES.TemplateLiteral:
      return value.expressions.flatMap(part => getParts(part, key, services));
    case AST_NODE_TYPES.ArrayExpression:
      return value.elements.flatMap(part => part ? getParts(part.type === AST_NODE_TYPES.SpreadElement ? part.argument : part, key, services) : []);
    case AST_NODE_TYPES.ObjectExpression:
      return value.properties.flatMap(part => getParts(part.type === AST_NODE_TYPES.SpreadElement ? part.argument : part.value, key, services));
    default:
      return [];
  }
}

/**
 * Finds the reads of a signal in a part of a new value.
 *
 * @param node - The part.
 * @param key - The text naming the signal.
 * @param services - The source and the types.
 * @returns The part itself when it reads the signal, the reads it is built from otherwise.
 */
function getParts(node: TSESTree.Node, key: string, services: RuleServices): readonly TSESTree.Node[] {
  const part = unwrap(node);
  const signal = getRead(part, services);
  return signal && getSignalKey(signal, services) === key ? [part] : getPreviousValues(part, key, services);
}
