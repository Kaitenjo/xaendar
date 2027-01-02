import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import { SymbolFlags, type Type, type TypeChecker } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { getConstantValue } from '../../utils/constant/constant.utils';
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
  /**
   * The item of the list the change is of, `undefined` when the value holds no list or the change is not of one item.
   */
  readonly item?: Item | undefined;
};

/**
 * How the code reached the item of a list it changes: by its position, as one it names, or as each of them in turn.
 */
type Item = { readonly index: string } | { readonly name: string } | 'each';

/**
 * What the change goes through, from the object changed to the signal.
 */
type Path = Omit<Holder, 'signal'>;

/**
 * The methods of an array giving one of its items.
 */
const ITEM_METHODS = /^(?:at|find|findLast)$/;

/**
 * The methods of an array giving a list of the same items.
 */
const LIST_METHODS = /^(?:filter|reverse|slice|sort|toReversed|toSorted)$/;

/**
 * The methods of an array calling the function they are given with each item first.
 */
const EACH_METHODS = /^(?:every|filter|find|findIndex|findLast|findLastIndex|flatMap|forEach|map|some)$/;

/**
 * The methods of an array putting new items in it.
 */
const ADDING_METHODS = /^(?:fill|push|splice|unshift)$/;

/**
 * Reports the value of a signal changed in place (`items().push(item)`, `user().name = 'Ada'`): the signal still holds the
 * same object, so that nothing reading it is updated.
 *
 * N.B. Deliberate: only plain data is looked at. An element a query gives, an instance of a class and an object with
 * methods change their own state, and writing one of their properties is how they are used. An item changed in a new list
 * (`update(list => list.map(todo => { todo.done = true; return todo; }))`) is reported, though the effects reading the list
 * run again: the row of a `@for` compares the items, and the object is the same.
 */
export const noSignalMutation = createRule({
  name: 'no-signal-mutation',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow changing the value of a signal in place, which updates nothing' },
    messages: {
      mutation: 'This changes the value of {{signal}} in place: the signal holds the same object, so nothing reading it is updated. Write a new value, as in {{signal}}.set({{example}}).',
      item: 'This changes an item of {{signal}} in place, which updates nothing by itself, and even in a new list it is the same object, so its row of a @for stays as it was. Write a copy of the item, as in {{signal}}.set({{example}}).',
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
      const holder = findHolder(target, { member }, services, checker);
      if (holder) {
        // A computed, an input or a query: its value is written elsewhere
        const writable = getConstituents(services.types.getTypeAtLocation(holder.signal)).some(type => type.getProperty('set'));
        const messageId = holder.item ? 'item' : 'mutation';
        context.report({ node, messageId: writable ? messageId : 'readOnly', data: { signal: context.sourceCode.getText(holder.signal), example: getExample(holder, services, checker) } });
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
 * Finds the signal holding an object, through its properties, the lists it is an item of and the constants it was read into.
 *
 * @param node - The object.
 * @param path - What the change goes through, from the object changed to this one.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @param followed - The variables followed so far, each once: one may name itself.
 * @returns The signal, `undefined` when none holds the object, or something with a state of its own does.
 */
function findHolder(node: TSESTree.Node, path: Path, services: RuleServices, checker: TypeChecker, followed: Set<TSESTree.Node> = new Set()): Holder | undefined {
  const inner = unwrap(node);
  if (!getConstituents(services.types.getTypeAtLocation(inner)).every(type => isData(type, checker))) {
    return undefined;
  }

  const signal = getRead(inner, services);
  if (signal) {
    return { signal, ...path };
  }

  // The property changed is the one of the item when the item is the object changed, and not when it holds that object
  const member = path.item ? undefined : path.member;
  if (inner.type === AST_NODE_TYPES.MemberExpression) {
    const list = inner.computed && isArray(inner.object, services, checker) ? getList(inner.object, services) : inner.object;
    return findHolder(list, list === inner.object ? { member: inner } : { member, item: { name: 'found' } }, services, checker, followed);
  }

  if (inner.type === AST_NODE_TYPES.CallExpression) {
    return findItemHolder(inner, member, services, checker, followed);
  }

  const variable = inner.type === AST_NODE_TYPES.Identifier ? findVariable(services.sourceCode.getScope(inner), inner) : undefined;
  const definition = variable?.defs[0];
  // A parameter written again may hold a copy: `list = [...list]`
  if (!definition || followed.has(definition.node) || variable!.references.some(reference => reference.isWrite() && !reference.init)) {
    return undefined;
  }

  followed.add(definition.node);
  const value = getConstantValue(inner, services);
  if (value) {
    return findHolder(value, path, services, checker, followed);
  }

  // The previous value given by `update`
  const fn = isFunction(definition.node) && definition.node.params[0] === definition.name ? definition.node : undefined;
  const write = fn && getWrite(fn.parent, services);
  if (write) {
    return write.method === 'update' ? { signal: write.signal, ...path } : undefined;
  }

  const list = fn ? getCallbackList(fn) : getLoopList(definition.node, definition.name);
  return list && isArray(list, services, checker) ? findHolder(getList(list, services), { member, item: 'each' }, services, checker, followed) : undefined;
}

/**
 * Finds the signal holding the collection a method gives an item of: `todos().find(…)`, `todos().at(-1)`, `todos().get(id)`.
 *
 * @param call - The call of the method.
 * @param member - The property of the item changed, when it is one.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @param followed - The variables followed so far.
 * @returns The signal, `undefined` when what is called gives no item.
 */
function findItemHolder({ callee, arguments: [argument] }: TSESTree.CallExpression, member: TSESTree.MemberExpression | undefined, services: RuleServices, checker: TypeChecker, followed: Set<TSESTree.Node>): Holder | undefined {
  const method = callee.type === AST_NODE_TYPES.MemberExpression ? getPropertyName(callee) : undefined;
  if (!method || !argument) {
    return undefined;
  }

  const { object } = callee as TSESTree.MemberExpression;
  const index = { index: services.sourceCode.getText(argument) };
  if (method === 'get' && getConstituents(services.types.getTypeAtLocation(object)).some(type => getCollection(type, checker) === 'Map')) {
    return findHolder(object, { member, item: index }, services, checker, followed);
  }

  if (!ITEM_METHODS.test(method) || !isArray(object, services, checker)) {
    return undefined;
  }

  // The position in a list made from the one of the signal is not the one in it
  const list = getList(object, services);
  return findHolder(list, { member, item: method === 'at' && list === object ? index : { name: 'found' } }, services, checker, followed);
}

/**
 * Gives the list whose items a function is called with, each in turn: `todos()` for the one in `todos().forEach(todo => …)`.
 *
 * @param fn - The function.
 * @returns The object of the method, `undefined` for a function given to anything else.
 */
function getCallbackList({ parent }: TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression): TSESTree.Node | undefined {
  return parent.type === AST_NODE_TYPES.CallExpression && parent.callee.type === AST_NODE_TYPES.MemberExpression && EACH_METHODS.test(getPropertyName(parent.callee) ?? '') ? parent.callee.object : undefined;
}

/**
 * Gives the list whose items a variable holds, each in turn: `todos()` for the one of `for (const todo of todos())`.
 *
 * @param declaration - The node declaring the variable.
 * @param name - Its name there.
 * @returns The list of the loop, `undefined` for a `let`, a name taken from a pattern and any other variable.
 */
function getLoopList(declaration: TSESTree.Node, name: TSESTree.Node): TSESTree.Node | undefined {
  if (declaration.type !== AST_NODE_TYPES.VariableDeclarator || declaration.id !== name || declaration.parent.kind !== 'const') {
    return undefined;
  }

  const { parent } = declaration.parent;
  return parent.type === AST_NODE_TYPES.ForOfStatement ? parent.right : undefined;
}

/**
 * Gives the list the items of another come from: `todos()` for `todos().filter(…)`, `[...todos()]` and a constant holding
 * one of them. A constant given new items is not followed: the one changed may be a copy
 * (`next[0] = { ...next[0] }; next[0].done = true`).
 *
 * @param node - The expression of the list.
 * @param services - The source and the types.
 * @returns The expression of the first list, the one given when it is not made from another.
 */
function getList(node: TSESTree.Node, services: RuleServices): TSESTree.Node {
  const followed: Set<TSESTree.Node> = new Set();
  let list = node;
  for (let next: TSESTree.Node | undefined = node; next && !followed.has(next);) {
    list = next;
    followed.add(next);
    const value = unwrap(next);
    if (value.type === AST_NODE_TYPES.CallExpression) {
      const { callee } = value;
      next = callee.type === AST_NODE_TYPES.MemberExpression && LIST_METHODS.test(getPropertyName(callee) ?? '') ? callee.object : undefined;
    } else if (value.type === AST_NODE_TYPES.ArrayExpression) {
      const [first] = value.elements;
      next = value.elements.length === 1 && first?.type === AST_NODE_TYPES.SpreadElement ? first.argument : undefined;
    } else {
      // The empty list of a value that may not be there: `todos() ?? []`
      next = value.type === AST_NODE_TYPES.LogicalExpression && value.operator !== '&&' ? value.left : getConstantValue(value, services);
      if (value.type === AST_NODE_TYPES.Identifier && hasNewItems(value, services)) {
        next = undefined;
      }
    }
  }

  return list;
}

/**
 * Tells whether the code puts items of its own in the list a variable holds.
 *
 * @param node - The variable.
 * @param services - The source and the types.
 * @returns `true` when one is assigned to a position, or given to a method such as `push`.
 */
function hasNewItems(node: TSESTree.Identifier, { sourceCode }: RuleServices): boolean {
  return findVariable(sourceCode.getScope(node), node)?.references.some(({ identifier: { parent: member } }) => member.type === AST_NODE_TYPES.MemberExpression
    && (member.parent.type === AST_NODE_TYPES.AssignmentExpression && member.parent.left === member
      || member.parent.type === AST_NODE_TYPES.CallExpression && ADDING_METHODS.test(getPropertyName(member) ?? ''))) === true;
}

/**
 * Tells whether an expression gives an array.
 *
 * @param node - The expression.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @returns `true` when one of its types is an array or a tuple.
 */
function isArray(node: TSESTree.Node, services: RuleServices, checker: TypeChecker): boolean {
  return getConstituents(services.types.getTypeAtLocation(node)).some(type => getCollection(type, checker) === 'Array');
}

/**
 * Writes an example of a new value for a signal, a copy of the one it holds with the change.
 *
 * @param holder - The signal, with the property changed.
 * @param services - The source and the types.
 * @param checker - The type checker.
 * @returns The code of the example, on the value of the signal and not on the object inside it that is changed.
 */
function getExample({ signal, member, item }: Holder, services: RuleServices, checker: TypeChecker): string {
  const value = `${services.sourceCode.getText(signal)}()`;
  const collection = getConstituents(services.types.getTypeAtLocation(signal))
    .flatMap(type => type.getCallSignatures()).flatMap(call => getConstituents(call.getReturnType()))
    .map(type => getCollection(type, checker)).find(name => name !== undefined);
  const property = member && services.sourceCode.getText(member.property);
  const copy = `${member?.computed ? `[${property}]` : property ?? 'name'}: value }`;
  if (item && typeof item === 'object' && 'index' in item) {
    return collection === 'Map' ? `new Map(${value}).set(${item.index}, changed)` : `${value}.with(${item.index}, changed)`;
  }

  if (item) {
    // The item may be a list itself, a row of a grid, which is not copied as an object is
    const plain = member !== undefined && !isArray(member.object, services, checker);
    return item === 'each' ? `${value}.map(item => ${plain ? `({ ...item, ${copy})` : 'changed'})` : `${value}.map(item => item === ${item.name} ? ${plain ? `{ ...item, ${copy}` : 'changed'} : item)`;
  }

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
      return `{ ...${value}, ${copy}`;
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
