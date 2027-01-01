import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import type { ReactiveFunction } from '../../types/reactive-function.type';
import type { RuleServices } from '../../types/rule-services.type';
import { getPropertyName } from '../signal-types/signal-types.utils';

/**
 * The functions of the packages whose first argument is tracked, with what it is for.
 */
const TRACKING_FUNCTIONS: Readonly<Record<string, ReactiveFunction['kind'] | undefined>> = Object.assign(Object.create(null), {
  effect: 'effect',
  computed: 'computed',
  writableComputed: 'computed',
  watch: 'computed',
  resource: 'computed',
  debounced: 'computed',
  throttled: 'computed',
  fromAsyncIterable: 'computed',
  fromEvent: 'computed',
  fromObservable: 'computed',
  until: 'computed',
  httpResource: 'computed'
});

/**
 * What declares the `effect()` of an owner: the components, the directives, and the type of what has one.
 */
const EFFECT_OWNERS: ReadonlySet<string | undefined> = new Set(['CustomElement', 'CustomDirective', 'EffectOwner']);

/**
 * The package a name must be imported from.
 */
const XAENDAR_PACKAGE = /^@xaendar\//;

/**
 * Gives the name a package of Xaendar exports a function with, whatever the file calls it.
 *
 * @param node - What is called.
 * @param services - The source and the types.
 * @returns The exported name, `undefined` for a function that is not imported by name from a package of Xaendar.
 */
export function getXaendarImport(node: TSESTree.Node, { sourceCode }: RuleServices): string | undefined {
  if (node.type !== AST_NODE_TYPES.Identifier) {
    return undefined;
  }

  const definition = findVariable(sourceCode.getScope(node), node)?.defs[0]?.node;
  if (definition?.type !== AST_NODE_TYPES.ImportSpecifier || !XAENDAR_PACKAGE.test((definition.parent as TSESTree.ImportDeclaration).source.value)) {
    return undefined;
  }

  return definition.imported.type === AST_NODE_TYPES.Identifier ? definition.imported.name : definition.imported.value;
}

/**
 * Gives the functions a call tracks the reads of, written in the call itself: `effect(() => …)`, `this.effect(() => …)`,
 * `watch([() => …, count], …)`.
 *
 * @param call - The call.
 * @param services - The source and the types.
 * @returns The functions, none for any other call.
 */
export function getReactiveFunctions(call: TSESTree.CallExpression, services: RuleServices): readonly ReactiveFunction[] {
  const kind = getKind(call.callee, services);
  if (!kind || !call.arguments.length) {
    return [];
  }

  const [source] = call.arguments;
  const candidates = source.type === AST_NODE_TYPES.ArrayExpression ? source.elements : [source];
  return candidates.flatMap(fn => isFunction(fn) ? { fn, kind } : []);
}

/**
 * Tells whether a node is a function written in place.
 *
 * @param node - The node.
 * @returns `true` for an arrow function or a function expression.
 */
export function isFunction(node: TSESTree.Node | null | undefined): node is TSESTree.ArrowFunctionExpression | TSESTree.FunctionExpression {
  return node?.type === AST_NODE_TYPES.ArrowFunctionExpression || node?.type === AST_NODE_TYPES.FunctionExpression;
}

/**
 * Tells what the first argument of a call is for.
 *
 * @param callee - What is called.
 * @param services - The source and the types.
 * @returns The kind of the function, `undefined` when it is not tracked.
 */
function getKind(callee: TSESTree.Expression, services: RuleServices): ReactiveFunction['kind'] | undefined {
  if (callee.type !== AST_NODE_TYPES.MemberExpression) {
    const name = getXaendarImport(callee, services);
    return name === undefined ? undefined : TRACKING_FUNCTIONS[name];
  }

  if (getPropertyName(callee) !== 'effect') {
    return undefined;
  }

  const declaration = services.types.getTypeAtLocation(callee.object).getProperty('effect')?.declarations?.[0];
  // A method of a class, or the member of a type literal an alias names
  const owner = declaration?.parent as { readonly name?: { readonly text: string }, readonly parent?: { readonly name?: { readonly text: string } } } | undefined;
  return EFFECT_OWNERS.has(owner?.name?.text ?? owner?.parent?.name?.text) ? 'effect' : undefined;
}
