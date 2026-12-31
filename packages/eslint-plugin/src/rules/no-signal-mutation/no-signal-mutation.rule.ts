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
 * A signal whose value is changed in place.
 */
type Holder = {
  /**
   * The expression of the signal.
   */
  readonly signal: TSESTree.Expression;
  /**
   * The property of the value the change goes through, `undefined` when it is of the value itself.
   */
  readonly member: TSESTree.MemberExpression | undefined;
};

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
      mutation: 'This changes the value of {{signal}} in place: the signal holds the same object, so nothing reading it is updated. Write a new value, as in {{signal}}.set({{example}}).',
      readOnly: 'This changes the value of {{signal}} in place: the signal holds the same object, so nothing reading it is updated. Have the code writing that value write a new one.'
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
     * @param member - The property of the object changed, when it is one.
     */
    const check = (node: TSESTree.Node, target: TSESTree.Node, member?: TSESTree.MemberExpression): void => {
      const holder = findHolder(target, member, services, checker);
      if (holder) {
        // A computed, an input or a query: its value is written elsewhere
        const writable = getConstituents(services.types.getTypeAtLocation(holder.signal)).some(type => type.getProperty('set'));
        context.report({ node, messageId: writable ? 'mutation' : 'readOnly', data: { signal: context.sourceCode.getText(holder.signal), example: getExample(holder, services, checker) } });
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
        check(node, written.object, written);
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
 * @param member - The property of the object the change goes through.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @param followed - The constants followed so far, each once: one may name itself.
 * @returns The signal, `undefined` when none holds the object, or something with a state of its own does.
 */
function findHolder(node: TSESTree.Node, member: TSESTree.MemberExpression | undefined, services: RuleServices, checker: TypeChecker, followed: ReadonlySet<TSESTree.Node> = new Set()): Holder | undefined {
  const inner = unwrap(node);
  if (!getConstituents(services.types.getTypeAtLocation(inner)).every(type => isData(type, checker))) {
    return undefined;
  }

  if (inner.type === AST_NODE_TYPES.MemberExpression) {
    return findHolder(inner.object, inner, services, checker, followed);
  }

  if (inner.type !== AST_NODE_TYPES.Identifier) {
    const signal = getRead(inner, services);
    return signal && { signal, member };
  }

  const definition = findVariable(services.sourceCode.getScope(inner), inner)?.defs[0];
  if (definition?.node.type === AST_NODE_TYPES.VariableDeclarator) {
    const { id, init, parent } = definition.node;
    const follows = parent.kind === 'const' && id.type === AST_NODE_TYPES.Identifier && !followed.has(definition.node);
    return follows && init ? findHolder(init, member, services, checker, new Set([...followed, definition.node])) : undefined;
  }

  // The previous value given by `update`
  const fn = definition?.node;
  const write = isFunction(fn) && fn.params[0] === definition!.name && fn.parent.type === AST_NODE_TYPES.CallExpression ? getWrite(fn.parent, services) : undefined;
  return write?.method === 'update' ? { signal: write.signal, member } : undefined;
}

/**
 * Writes an example of a new value for a signal, a copy of the one it holds with the change.
 *
 * @param holder - The signal, with the property changed.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @returns The code of the example, on the value of the signal and not on the object inside it that is changed.
 */
function getExample({ signal, member }: Holder, services: RuleServices, checker: TypeChecker): string {
  const value = `${services.sourceCode.getText(signal)}()`;
  const collection = getConstituents(services.types.getTypeAtLocation(signal))
    .flatMap(type => type.getCallSignatures()).flatMap(call => getConstituents(call.getReturnType()))
    .map(type => getCollection(type, checker)).find(name => name !== undefined);
  const property = member && services.sourceCode.getText(member.property);
  switch (collection) {
    case 'Array':
      return member?.computed ? `${value}.with(${property}, changed)` : `[...${value}, item]`;
    case 'Map':
      return `new Map(${value}).set(key, value)`;
    case 'Set':
      return `new Set(${value}).add(item)`;
    case 'Date':
      return `new Date(${value})`;
    default:
      return `{ ...${value}, ${member?.computed ? `[${property}]` : property ?? 'name'}: value }`;
  }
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
