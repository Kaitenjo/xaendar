import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getConstituents, isSignal, isSignalType, unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The global functions reading the value they are given, for which a signal is a function.
 */
const CONVERSIONS = /^(?:Boolean|JSON\.stringify|Number|String)$/;

/**
 * Reports a signal used as its value without the call reading it, where TypeScript accepts a function: in a text, which
 * holds its code, and in a condition, always true.
 */
export const noUncalledSignal = createRule({
  name: 'no-uncalled-signal',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a signal without its call in a text or in a condition' },
    messages: {
      text: '{{signal}} is a signal, whose text is the code of a function: call it to read its value, {{signal}}().',
      condition: '{{signal}} is a signal, always true: call it to read its value, {{signal}}().'
    },
    fixable: 'code',
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    const { strict, strictNullChecks } = services.types.program.getCompilerOptions();
    // Without the checks of null no type tells a signal that may be missing
    const checksConditions = strictNullChecks ?? strict ?? true;

    /**
     * Reports an expression giving a signal.
     *
     * @param node - The expression.
     * @param messageId - What the expression is used for.
     */
    const check = (node: TSESTree.Node, messageId: 'text' | 'condition'): void => {
      const value = unwrap(node);
      const types = getConstituents(services.types.getTypeAtLocation(node));
      const always = types.every(isSignalType);
      // A signal that may be missing says something in a condition
      if (messageId === 'condition' ? !checksConditions || !always : !isSignal(node, services)) {
        return;
      }

      const named = value.type === AST_NODE_TYPES.Identifier || value.type === AST_NODE_TYPES.MemberExpression;
      context.report({ node, messageId, data: { signal: context.sourceCode.getText(node) }, fix: always && named ? fixer => fixer.insertTextAfter(node, '()') : null });
    };

    /**
     * Checks the condition of a statement or of a conditional expression.
     *
     * @param node - The node with the condition.
     */
    const checkTest = (node: { readonly test: TSESTree.Expression | null }): void => {
      if (node.test) {
        check(node.test, 'condition');
      }
    };

    return {
      TemplateLiteral(node) {
        // The function of a tagged template is given the signal itself
        if (node.parent.type !== AST_NODE_TYPES.TaggedTemplateExpression) {
          node.expressions.forEach(expression => check(expression, 'text'));
        }
      },
      'BinaryExpression[operator="+"]'(node: TSESTree.BinaryExpression) {
        check(node.left, 'text');
        check(node.right, 'text');
      },
      'AssignmentExpression[operator="+="]': (node: TSESTree.AssignmentExpression) => check(node.right, 'text'),
      CallExpression(node) {
        if (node.arguments.length && CONVERSIONS.test(context.sourceCode.getText(node.callee))) {
          check(node.arguments[0], 'text');
        }
      },
      'UnaryExpression[operator="!"]': (node: TSESTree.UnaryExpression) => check(node.argument, 'condition'),
      'LogicalExpression[operator!="??"]': (node: TSESTree.LogicalExpression) => check(node.left, 'condition'),
      IfStatement: checkTest,
      ConditionalExpression: checkTest,
      WhileStatement: checkTest,
      DoWhileStatement: checkTest,
      ForStatement: checkTest
    };
  }
});
