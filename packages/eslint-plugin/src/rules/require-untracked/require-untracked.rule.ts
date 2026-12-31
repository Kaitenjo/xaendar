import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getHtmlValues } from '../../utils/html-values/html-values.utils';
import { getPropertyName } from '../../utils/signal-types/signal-types.utils';
import { visitTrackedCode } from '../../utils/tracked-code/tracked-code.utils';

/**
 * A name only a custom element has, or the tag of one.
 */
const CUSTOM_ELEMENT = /^[a-z][^\s-]*-|<[a-z][^\s>/-]*-/;

/**
 * Reports an effect calling `dispatchEvent` or creating a custom element with its reads tracked: the listeners added with
 * `addEventListener`, the constructor and the callbacks of the element run at once, and the signals they read would run the
 * effect again. The `dispatch` of an output, the `set` of a model and `createComponent` already run them untracked, and nothing is tracked after an `await`.
 */
export const requireUntracked = createRule({
  name: 'require-untracked',
  meta: {
    type: 'problem',
    docs: { description: 'Require untracked around dispatchEvent and the custom elements created in an effect' },
    messages: {
      dispatch: 'The listeners added with addEventListener run at once: the signals they read become dependencies of the effect, which runs again when they change. Read what the event needs first, then dispatch it in untracked(() => …), or declare it with @Event, whose dispatch does.',
      create: 'The code of a custom element runs at once: the signals it reads become dependencies of the effect, which runs again when they change. Create it in untracked(() => …), or with createComponent, which does.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return visitTrackedCode(services, (node, { awaited }) => {
      const messageId = awaited === 'always' ? undefined : getProblem(node, services);
      if (messageId) {
        context.report({ node, messageId });
      }
    });
  }
});

/**
 * Tells what the code of others a node runs is.
 *
 * @param node - The node.
 * @param services - The source and the types.
 * @returns `'dispatch'` for the listeners of an event, `'create'` for the code of an element, `undefined` for none.
 */
function getProblem(node: TSESTree.Node, services: RuleServices): 'dispatch' | 'create' | undefined {
  const html = getHtmlValues(node, services);
  if (html.length) {
    return html.some(text => CUSTOM_ELEMENT.test(services.sourceCode.getText(text))) ? 'create' : undefined;
  }

  if (node.type !== AST_NODE_TYPES.CallExpression || node.callee.type !== AST_NODE_TYPES.MemberExpression) {
    return undefined;
  }

  switch (getPropertyName(node.callee)) {
    case 'dispatchEvent':
      return 'dispatch';
    case 'createElement': {
      const [name] = node.arguments;
      return name?.type === AST_NODE_TYPES.Literal && CUSTOM_ELEMENT.test(String(name.value)) ? 'create' : undefined;
    }
    default:
      return undefined;
  }
}
