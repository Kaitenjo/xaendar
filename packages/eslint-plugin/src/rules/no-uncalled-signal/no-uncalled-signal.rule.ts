import { AST_NODE_TYPES, type TSESLint, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import { getDecorators, isPropertyDeclaration } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { isFunction } from '../../utils/reactive-functions/reactive-functions.utils';
import { getConstituents, getPropertyName, isSignal, isSignalType, unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The global functions reading the value they are given, for which a signal is a function: not `JSON.stringify`, which writes
 * the value of a signal (its `toJSON`).
 */
const CONVERSIONS = /^(?:Boolean|Number|String)$/;

/**
 * The properties of the value a signal seems to have without its call, which are the ones of a function.
 */
const FUNCTION_PROPERTIES = /^(?:length|name)$/;

/**
 * The methods of an array asking their function about each item.
 */
const PREDICATE_METHODS = /^(?:every|filter|find|findIndex|findLast|findLastIndex|some)$/;

/**
 * Reports a signal used as its value without the call reading it, where TypeScript accepts a function: in a text, which
 * holds its code, and in a condition, always true, as the answer of the function given to `filter`, `find` and the like is.
 * It reports the `length` and the `name` of a signal there too, which are the ones of a function: in a comparison or a
 * calculation the types of the signals make them an error already.
 *
 * N.B. Deliberate: a condition on a signal the types give for sure, while it may not be there yet, is not reported
 * (`mayBeMissing`), while its `length` is, which never tells whether there is one. `--fix` adds the call in the texts alone:
 * in a condition it is a suggestion, as the code may ask whether there is a signal, and calling the one that is missing
 * throws.
 */
export const noUncalledSignal = createRule({
  name: 'no-uncalled-signal',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow a signal without its call in a text or in a condition' },
    messages: {
      text: '{{signal}} is a signal, whose text is the code of a function: call it to read its value, {{call}}.',
      condition: '{{signal}} is a signal, always true: call it to read its value, {{call}}.',
      property: '{{signal}} is a signal, whose {{property}} is the one of a function: call it to read its value, {{call}}.',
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
     * Reports an expression giving a signal, or its `length` or `name`.
     *
     * @param node - The expression.
     * @param messageId - What the expression is used for.
     */
    const check = (node: TSESTree.Node, messageId: 'text' | 'condition'): void => {
      const value = unwrap(node);
      const access = getFunctionProperty(value, services);
      const target = access?.object ?? node;
      const types = getConstituents(services.types.getTypeAtLocation(target));
      const always = types.every(isSignalType);
      const isCondition = messageId === 'condition';
      // A signal that may be missing says something in a condition, its `length` does not
      if (isCondition && !access ? !checksConditions || !always || mayBeMissing(value, services) : !isSignal(target, services)) {
        return;
      }

      const { type } = unwrap(target);
      const named = type === AST_NODE_TYPES.Identifier || type === AST_NODE_TYPES.MemberExpression;
      const signal = context.sourceCode.getText(target);
      // The call after an assertion would be a part of its type
      const call = target.type === AST_NODE_TYPES.TSAsExpression || target.type === AST_NODE_TYPES.TSSatisfiesExpression ? `(${signal})()` : `${signal}()`;
      const fix = always && named ? (fixer: TSESLint.RuleFixer): TSESLint.RuleFix => fixer.replaceText(target, call) : null;
      const automatic = !isCondition && !mayBeMissing(target, services);
      const property = access && getPropertyName(access);
      context.report({
        node,
        messageId: property ? 'property' : messageId,
        data: { signal, property, call: property ? `${access.optional ? `${signal}?.()` : call}.${property}` : call },
        fix: automatic ? fix : null,
        suggest: !automatic && fix ? [{ messageId: 'call', fix }] : []
      });
    };

    /**
     * Checks an expression whose value only decides something: itself, or the sides that may be its value. The left side of
     * an `&&` and of an `||`, and the test of a conditional expression, are visited by themselves.
     *
     * @param node - The expression.
     */
    const checkCondition = (node: TSESTree.Node): void => {
      const value = unwrap(node);
      if (value.type === AST_NODE_TYPES.LogicalExpression) {
        // The left side of an `||` may be the value chosen, `(ready() && first) || second`: by itself it is reported only
        // when it is always a signal
        if (value.operator !== '&&' && isChoice(value.left) && !getConstituents(services.types.getTypeAtLocation(value.left)).every(isSignalType)) {
          checkCondition(value.left);
        }

        checkCondition(value.right);
      } else if (value.type === AST_NODE_TYPES.ConditionalExpression) {
        checkCondition(value.consequent);
        checkCondition(value.alternate);
      } else {
        check(node, 'condition');
      }
    };

    /**
     * Checks what the function given to a method of an array answers, `rows().filter(row => row.done)`.
     *
     * @param fn - The function.
     * @param answer - The value it returns.
     */
    const checkAnswer = (fn: TSESTree.Node | undefined, answer: TSESTree.Node): void => {
      if (isPredicate(fn, services) && !isParameter(answer, fn)) {
        checkCondition(answer);
      }
    };

    /**
     * Checks the condition of a statement or of a conditional expression.
     *
     * @param node - The node with the condition.
     */
    const checkTest = (node: { readonly test: TSESTree.Expression | null }): void => {
      if (node.test) {
        checkCondition(node.test);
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
      'UnaryExpression[operator="!"]': (node: TSESTree.UnaryExpression) => checkCondition(node.argument),
      'LogicalExpression[operator="&&"]': (node: TSESTree.LogicalExpression) => checkCondition(node.left),
      'LogicalExpression[operator="||"]': (node: TSESTree.LogicalExpression) => check(node.left, 'condition'),
      ArrowFunctionExpression(node) {
        if (node.body.type !== AST_NODE_TYPES.BlockStatement) {
          checkAnswer(node, node.body);
        }
      },
      ReturnStatement(node) {
        if (node.argument) {
          let fn: TSESTree.Node | undefined = node.parent;
          while (fn && !isFunction(fn) && fn.type !== AST_NODE_TYPES.FunctionDeclaration) {
            fn = fn.parent;
          }

          checkAnswer(fn, node.argument);
        }
      },
      IfStatement: checkTest,
      ConditionalExpression: checkTest,
      WhileStatement: checkTest,
      DoWhileStatement: checkTest,
      ForStatement: checkTest
    };
  }
});

/**
 * Tells whether an expression gives one of its sides.
 *
 * @param node - The expression.
 * @returns `true` for `a && b`, `a || b`, `a ?? b` and `a ? b : c`.
 */
function isChoice(node: TSESTree.Node): boolean {
  const { type } = unwrap(node);
  return type === AST_NODE_TYPES.LogicalExpression || type === AST_NODE_TYPES.ConditionalExpression;
}

/**
 * Tells whether a function is the one a method of an array asks about each item.
 *
 * @param fn - The function.
 * @param services - The source and the types.
 * @returns `false` for the one given to a method of the same name of something else, which may answer anything.
 */
function isPredicate(fn: TSESTree.Node | undefined, { types }: RuleServices): fn is TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression {
  if (!isFunction(fn) || fn.parent.type !== AST_NODE_TYPES.CallExpression || fn.parent.callee.type !== AST_NODE_TYPES.MemberExpression || !PREDICATE_METHODS.test(getPropertyName(fn.parent.callee) ?? '')) {
    return false;
  }

  const checker = types.program.getTypeChecker();
  return getConstituents(types.getTypeAtLocation(fn.parent.callee.object)).some(type => checker.isArrayType(type) || checker.isTupleType(type));
}

/**
 * Tells whether a function answers with the item itself: `filter(item => item)` takes out the holes of a list, which its
 * type may not tell.
 *
 * @param answer - The value it returns.
 * @param fn - The function.
 * @returns `false` for any other answer.
 */
function isParameter(answer: TSESTree.Node, { params: [parameter] }: TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression): boolean {
  const value = unwrap(answer);
  return value.type === AST_NODE_TYPES.Identifier && parameter?.type === AST_NODE_TYPES.Identifier && parameter.name === value.name;
}

/**
 * Gives an expression reading the `length` or the `name` of a signal.
 *
 * @param node - The expression.
 * @param services - The source and the types.
 * @returns The expression, `undefined` for any other, and when the property is a signal itself.
 */
function getFunctionProperty(node: TSESTree.Node, services: RuleServices): TSESTree.MemberExpression | undefined {
  return node.type === AST_NODE_TYPES.MemberExpression && FUNCTION_PROPERTIES.test(getPropertyName(node) ?? '') && isSignal(node.object, services) && !isSignal(node, services)
    ? node
    : undefined;
}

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
