import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getHtmlValue } from '../../utils/html-values/html-values.utils';
import { getReactiveFunctions } from '../../utils/reactive-functions/reactive-functions.utils';
import { getConstituents, getPropertyName } from '../../utils/signal-types/signal-types.utils';
import { visitSynchronousCode } from '../../utils/synchronous-code/synchronous-code.utils';

/**
 * A name only a custom element has, or the tag of one.
 */
const CUSTOM_ELEMENT = /^[a-z][^\s-]*-|<[a-z][^\s>/-]*-/;

/**
 * Reports an effect dispatching an event or creating a custom element with its reads tracked: the listeners, the
 * constructor and the callbacks of the element run at once, and the signals they read would run the effect again.
 */
export const requireUntracked = createRule({
  name: 'require-untracked',
  meta: {
    type: 'problem',
    docs: { description: 'Require untracked around the events dispatched and the custom elements created in an effect' },
    messages: {
      dispatch: 'The listeners of the event run at once: the signals they read become dependencies of the effect, which runs again when they change. Read what the event needs first, then dispatch it in untracked(() => …).',
      create: 'The code of a custom element runs at once: the signals it reads become dependencies of the effect, which runs again when they change. Create it in untracked(() => …), or with createComponent, which does.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return {
      CallExpression(call) {
        getReactiveFunctions(call, services).forEach(({ fn }) => visitSynchronousCode(fn.body, services, (node, tracked) => {
          const messageId = tracked ? getProblem(node, services) : undefined;
          if (messageId) {
            context.report({ node, messageId });
          }
        }));
      }
    };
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
  const html = getHtmlValue(node);
  if (html) {
    return CUSTOM_ELEMENT.test(services.sourceCode.getText(html)) ? 'create' : undefined;
  }

  if (node.type !== AST_NODE_TYPES.CallExpression || node.callee.type !== AST_NODE_TYPES.MemberExpression) {
    return undefined;
  }

  switch (getPropertyName(node.callee)) {
    case 'dispatchEvent':
      return 'dispatch';
    case 'dispatch':
      return getConstituents(services.types.getTypeAtLocation(node.callee.object)).some(type => type.aliasSymbol?.name === 'Output' || type.getSymbol()?.name === 'Output') ? 'dispatch' : undefined;
    case 'createElement': {
      const [name] = node.arguments;
      return name?.type === AST_NODE_TYPES.Literal && CUSTOM_ELEMENT.test(String(name.value)) ? 'create' : undefined;
    }
    default:
      return undefined;
  }
}
