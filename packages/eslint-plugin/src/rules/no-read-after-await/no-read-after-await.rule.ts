import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getRead, getSignalKey } from '../../utils/signal-types/signal-types.utils';
import { visitTrackedCode } from '../../utils/tracked-code/tracked-code.utils';

/**
 * Reports the signals an asynchronous effect reads after an `await`: the run is over by then, and they are not tracked. Nor
 * are the ones a generator reads after a `yield`.
 */
export const noReadAfterAwait = createRule({
  name: 'no-read-after-await',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow reading a signal after an await in an effect or a computed, which does not track it' },
    messages: {
      untracked: '{{signal}} is read after an await or a yield, where nothing tracks it: its changes do not run this function again. Read it before the first one, or in untracked(() => …) when only its value now is needed.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return visitTrackedCode(services, (node, { awaited, read }) => {
      const signal = awaited === 'never' ? undefined : getRead(node, services);
      const key = signal && getSignalKey(signal, services);
      if (signal && (key === undefined || !read.has(key))) {
        context.report({ node, messageId: 'untracked', data: { signal: context.sourceCode.getText(node) } });
      }
    });
  }
});
