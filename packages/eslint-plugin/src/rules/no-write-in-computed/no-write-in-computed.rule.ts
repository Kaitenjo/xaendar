import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getReactiveFunctions } from '../../utils/reactive-functions/reactive-functions.utils';
import { getWrite } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * Reports a signal written by the function of a `computed`, or by any other giving a value (the source of a `watch` or
 * of an `until`, the parameters of a `resource`): it runs when the value is read, as many times as it takes, or never. The
 * body of a generator (`fromAsyncIterable(async function* () { … })`) runs apart, for each value it gives.
 */
export const noWriteInComputed = createRule({
  name: 'no-write-in-computed',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow writing a signal in a function giving a value, which runs only when it is read' },
    messages: {
      write: 'This function gives a value, and runs only when the value is read: {{signal}} may be written late, more than once or never. Compute it in a computed of its own, or write it in an effect.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return {
      CallExpression(call) {
        getReactiveFunctions(call, services).forEach(({ fn, kind }) => kind === 'computed' && !fn.generator && visitSynchronousCode(fn.body, services, node => {
          const write = getWrite(node, services);
          if (write) {
            context.report({ node, messageId: 'write', data: { signal: context.sourceCode.getText(write.signal) } });
          }
        }));
      }
    };
  }
});
