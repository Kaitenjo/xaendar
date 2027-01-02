import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getConstituents, getRead, getSignalKey, getWrite, unwrap } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * Reports a field whose value reads a signal (`double = this.count() * 2`): it is computed once, when the object is
 * created, before the inputs of a component are given. So it does an input read in the constructor, at that same time.
 *
 * N.B. Deliberate: in a constructor only the inputs are reported. A field seems to follow the signal it reads, while a
 * constructor plainly runs once, and reading there a signal of its own is right.
 */
export const noReadAtCreation = createRule({
  name: 'no-read-at-creation',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow reading a signal in the value of a field, computed once, and an input in the constructor, before it is given' },
    messages: {
      once: '{{signal}} is read once, when the object is created: the field does not follow its changes, and an input still has its default value. Use computed(() => …), or untracked(() => …) when the first value is what the field needs.',
      early: '{{signal}} is read before the inputs are given, which happens after the constructor: it still has its default value, undefined when it is required. Use computed(() => …), read it in onInit() or in an effect, or in untracked(() => …) when the default value is what you need.'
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

    return {
      PropertyDefinition: check,
      AccessorProperty: check,
      'MethodDefinition[kind="constructor"]'({ value: { body } }: TSESTree.MethodDefinition) {
        // An overload has none
        if (!body) {
          return;
        }

        // A model the constructor writes holds that value
        const written: Set<string | undefined> = new Set();
        visitSynchronousCode(body, services, (node, tracked) => {
          const write = getWrite(node, services);
          if (write) {
            written.add(getSignalKey(write.signal, services));
          }

          const signal = tracked ? getRead(node, services) : undefined;
          if (signal && isOwnInput(unwrap(signal), services) && !written.has(getSignalKey(signal, services))) {
            context.report({ node, messageId: 'early', data: { signal: context.sourceCode.getText(node) } });
          }
        });
      }
    };
  }
});

/**
 * Tells whether an expression is an input of the component or of the directive itself, a model included. The mark the types
 * of `@xaendar/core` give an input tells it (TypeScript adds a number to the name of a symbol).
 *
 * @param node - The expression of the signal.
 * @param services - The source and the types.
 * @returns `false` for any other signal, and for the input of another component.
 */
function isOwnInput(node: TSESTree.Node, { types }: RuleServices): boolean {
  return node.type === AST_NODE_TYPES.MemberExpression && node.object.type === AST_NODE_TYPES.ThisExpression
    && getConstituents(types.getTypeAtLocation(node)).some(type => type.getProperties().some(({ name }) => name.startsWith('__@INPUT_SIGNAL_INSTANCE_SYMBOL')));
}
