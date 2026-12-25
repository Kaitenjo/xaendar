import type { TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getRead } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * Reports a field whose value reads a signal (`double = this.count() * 2`): it is computed once, when the object is
 * created, before the inputs of a component are given.
 */
export const noReadInField = createRule({
  name: 'no-read-in-field',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow reading a signal in the value of a field, which is computed once' },
    messages: {
      once: '{{signal}} is read once, when the object is created: the field does not follow its changes, and an input still has its default value. Use computed(() => …), or untracked(() => …) when the first value is what the field needs.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };

    /**
     * Checks the value of a field.
     *
     * @param field - The field.
     */
    const check = (field: TSESTree.PropertyDefinition | TSESTree.AccessorProperty): void => {
      if (field.value && !field.static) {
        visitSynchronousCode(field.value, services, (node, tracked) => {
          if (tracked && getRead(node, services)) {
            context.report({ node, messageId: 'once', data: { signal: context.sourceCode.getText(node) } });
          }
        });
      }
    };

    return { PropertyDefinition: check, AccessorProperty: check };
  }
});
