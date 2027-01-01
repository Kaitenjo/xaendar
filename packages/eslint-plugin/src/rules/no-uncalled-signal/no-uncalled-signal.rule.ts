import { AST_NODE_TYPES, type TSESLint, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import { getDecorators, isPropertyDeclaration } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getConstituents, isSignal, isSignalType, unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The global functions reading the value they are given, for which a signal is a function: not `JSON.stringify`, which writes
 * the value of a signal (its `toJSON`).
 */
const CONVERSIONS = /^(?:Boolean|Number|String)$/;

/**
 * Reports a signal used as its value without the call reading it, where TypeScript accepts a function: in a text, which
 * holds its code, and in a condition, always true.
 *
 * N.B. Deliberate: a condition on a signal the types give for sure, while it may not be there yet, is not reported
 * (`mayBeMissing`). `--fix` adds the call in the texts alone: in a condition it is a suggestion, as the code may ask
 * whether there is a signal, and calling the one that is missing throws.
 */
export const noUncalledSignal = createRule({
  name: 'no-uncalled-signal',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a signal without its call in a text or in a condition' },
    messages: {
      text: '{{signal}} is a signal, whose text is the code of a function: call it to read its value, {{call}}.',
      condition: '{{signal}} is a signal, always true: call it to read its value, {{call}}.',
      call: 'Read its value.'
    },
    fixable: 'code',
    hasSuggestions: true,
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    const checker = services.types.program.getTypeChecker();
    // Without the checks of null no type tells a signal that may be missing. The types tell whether they are on: an option
    // left out has a default of its own in each version of TypeScript
    const checksConditions = !checker.isTypeAssignableTo(checker.getUndefinedType(), checker.getStringType());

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
      const isCondition = messageId === 'condition';
      // A signal that may be missing says something in a condition
      if (isCondition ? !checksConditions || !always || mayBeMissing(value, services) : !isSignal(node, services)) {
        return;
      }

      const named = value.type === AST_NODE_TYPES.Identifier || value.type === AST_NODE_TYPES.MemberExpression;
      const signal = context.sourceCode.getText(node);
      // The call after an assertion would be a part of its type
      const call = node.type === AST_NODE_TYPES.TSAsExpression || node.type === AST_NODE_TYPES.TSSatisfiesExpression ? `(${signal})()` : `${signal}()`;
      const fix = always && named ? (fixer: TSESLint.RuleFixer): TSESLint.RuleFix => fixer.replaceText(node, call) : null;
      const automatic = !isCondition && !mayBeMissing(value, services);
      context.report({
        node,
        messageId,
        data: { signal, call },
        fix: automatic ? fix : null,
        suggest: !automatic && fix ? [{ messageId: 'call', fix }] : []
      });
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

/**
 * Tells whether a signal the types give for sure may not be there: a variable written again after its declaration, a value
 * an assertion makes a signal (`cache.get(key)!`), a field declared with `!` that no decorator gives a value, an element of
 * an array or a property with any name, whose type says nothing of the ones missing without `noUncheckedIndexedAccess`.
 *
 * @param node - The expression of the signal.
 * @param services - The source and the types.
 * @param followed - The constants followed so far, each once: one may name itself.
 * @returns `true` when asking whether there is a signal makes sense.
 */
function mayBeMissing(node: TSESTree.Node, services: RuleServices, followed: ReadonlySet<TSESTree.Node> = new Set()): boolean {
  const value = unwrap(node);
  if (value !== node && !getConstituents(services.types.getTypeAtLocation(value)).every(isSignalType)) {
    return true;
  }

  if (value.type === AST_NODE_TYPES.MemberExpression) {
    return mayPropertyBeMissing(value.object, value.property, value.computed, services);
  }

  const variable = value.type === AST_NODE_TYPES.Identifier ? findVariable(services.sourceCode.getScope(value), value) : undefined;
  if (variable?.references.some(reference => reference.isWrite() && !reference.init)) {
    return true;
  }

  const parent = variable?.defs[0]?.name.parent;
  switch (parent?.type) {
    case AST_NODE_TYPES.VariableDeclarator:
      return parent.init !== null && !followed.has(parent) && mayBeMissing(parent.init, services, new Set([...followed, parent]));
    case AST_NODE_TYPES.Property:
      return mayPropertyBeMissing(parent.parent, parent.key, parent.computed, services);
    case AST_NODE_TYPES.ArrayPattern:
      return true;
    default:
      return false;
  }
}

/**
 * Tells whether the signal in a property may not be there, whatever the types say.
 *
 * @param object - The object with the property, or the pattern taking it from one.
 * @param key - The name of the property.
 * @param computed - Whether the name is an expression, in square brackets.
 * @param services - The source and the types.
 * @returns `true` for a field declared with `!` without a decorator, and for a name the type of the object does not have.
 */
function mayPropertyBeMissing(object: TSESTree.Node, key: TSESTree.Node, computed: boolean, { types }: RuleServices): boolean {
  let property;
  if (key.type === AST_NODE_TYPES.PrivateIdentifier) {
    property = types.getSymbolAtLocation(key);
  } else if (key.type === AST_NODE_TYPES.Literal) {
    property = types.getTypeAtLocation(object).getProperty(String(key.value));
  } else if (key.type === AST_NODE_TYPES.Identifier && !computed) {
    property = types.getTypeAtLocation(object).getProperty(key.name);
  }

  if (!property) {
    return !types.program.getCompilerOptions().noUncheckedIndexedAccess;
  }

  return property.declarations?.some(declaration => isPropertyDeclaration(declaration) && declaration.exclamationToken !== undefined && !getDecorators(declaration)) === true;
}
