import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import { SymbolFlags, type Type, type TypeChecker } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { isFunction } from '../../utils/reactive-functions/reactive-functions.utils';
import { getConstituents, getPropertyName, getRead, getWrite, unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The methods changing the collection they are called on, by the name of its type.
 */
const MUTATING_METHODS: ReadonlyMap<string, RegExp> = new Map([
  ['Array', /^(?:copyWithin|fill|pop|push|reverse|shift|sort|splice|unshift)$/],
  ['Map', /^(?:clear|delete|set)$/],
  ['Set', /^(?:add|clear|delete)$/],
  ['Date', /^set/]
]);

/**
 * Reports the value of a signal changed in place (`items().push(item)`, `user().name = 'Ada'`): the signal still holds the
 * same object, so that nothing reading it is updated.
 *
 * N.B. Deliberate: only plain data is looked at. An element a query gives, an instance of a class and an object with
 * methods change their own state, and writing one of their properties is how they are used.
 */
export const noSignalMutation = createRule({
  name: 'no-signal-mutation',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow changing the value of a signal in place, which updates nothing' },
    messages: {
      mutation: 'This changes the value of {{signal}} in place: the signal holds the same object, so nothing reading it is updated. Write a new value, as in {{signal}}.set({{example}}).'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    const checker = services.types.program.getTypeChecker();

    /**
     * Reports a node when it changes an object held by a signal.
     *
     * @param node - The node changing it.
     * @param target - The object changed.
     */
    const check = (node: TSESTree.Node, target: TSESTree.Node): void => {
      const signal = findHolder(target, services, checker);
      if (signal) {
        const text = context.sourceCode.getText(signal);
        const isArray = getConstituents(services.types.getTypeAtLocation(target)).some(type => getCollection(type, checker) === 'Array');
        context.report({ node, messageId: 'mutation', data: { signal: text, example: isArray ? `[...${text}(), item]` : `{ ...${text}(), name: value }` } });
      }
    };

    /**
     * Checks what an assignment, an increment or a `delete` writes.
     *
     * @param node - The node.
     * @param target - What it writes: the property of an object, or a variable.
     */
    const checkTarget = (node: TSESTree.Node, target: TSESTree.Node): void => {
      const written = unwrap(target);
      if (written.type === AST_NODE_TYPES.MemberExpression) {
        check(node, written.object);
      }
    };

    return {
      AssignmentExpression: node => checkTarget(node, node.left),
      UpdateExpression: node => checkTarget(node, node.argument),
      'UnaryExpression[operator="delete"]': (node: TSESTree.UnaryExpression) => checkTarget(node, node.argument),
      CallExpression(node) {
        if (node.callee.type !== AST_NODE_TYPES.MemberExpression) {
          return;
        }

        const { object } = node.callee;
        const method = getPropertyName(node.callee);
        if (method === 'assign' && object.type === AST_NODE_TYPES.Identifier && object.name === 'Object' && node.arguments.length) {
          check(node, node.arguments[0]);
        } else if (method && getConstituents(services.types.getTypeAtLocation(object)).some(type => MUTATING_METHODS.get(getCollection(type, checker) ?? '')?.test(method))) {
          check(node, object);
        }
      }
    };
  }
});

/**
 * Finds the signal holding an object, through its properties and the constants it was read into.
 *
 * @param node - The object.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @param followed - The constants followed so far, each once: one may name itself.
 * @returns The expression of the signal, `undefined` when none holds the object, or something with a state of its own does.
 */
function findHolder(node: TSESTree.Node, services: RuleServices, checker: TypeChecker, followed: ReadonlySet<TSESTree.Node> = new Set()): TSESTree.Expression | undefined {
  const inner = unwrap(node);
  if (!getConstituents(services.types.getTypeAtLocation(inner)).every(type => isData(type, checker))) {
    return undefined;
  }

  if (inner.type === AST_NODE_TYPES.MemberExpression) {
    return findHolder(inner.object, services, checker, followed);
  }

  if (inner.type !== AST_NODE_TYPES.Identifier) {
    return getRead(inner, services);
  }

  const definition = findVariable(services.sourceCode.getScope(inner), inner)?.defs[0];
  if (definition?.node.type === AST_NODE_TYPES.VariableDeclarator) {
    const { id, init, parent } = definition.node;
    const follows = parent.kind === 'const' && id.type === AST_NODE_TYPES.Identifier && !followed.has(definition.node);
    return follows && init ? findHolder(init, services, checker, new Set([...followed, definition.node])) : undefined;
  }

  // The previous value given by `update`
  const fn = definition?.node;
  const write = isFunction(fn) && fn.params[0] === definition!.name && fn.parent.type === AST_NODE_TYPES.CallExpression ? getWrite(fn.parent, services) : undefined;
  return write?.method === 'update' ? write.signal : undefined;
}

/**
 * Gives the name of the collection of JavaScript a type is.
 *
 * @param type - The type.
 * @param checker - The type checker.
 * @returns The name, `undefined` for any other type.
 */
function getCollection(type: Type, checker: TypeChecker): string | undefined {
  if (checker.isArrayType(type) || checker.isTupleType(type)) {
    return 'Array';
  }

  const name = type.getSymbol()?.name;
  return name !== undefined && MUTATING_METHODS.has(name) ? name : undefined;
}

/**
 * Tells whether a type is plain data: a collection, or an object without methods that is no instance of a class.
 *
 * @param type - The type.
 * @param checker - The type checker.
 * @returns `false` for an element, an instance and an object with methods.
 */
function isData(type: Type, checker: TypeChecker): boolean {
  const symbol = type.getSymbol();
  return getCollection(type, checker) !== undefined || !symbol
    || !(symbol.flags & SymbolFlags.Class) && !type.getProperties().some(({ flags }) => flags & SymbolFlags.Method);
}
