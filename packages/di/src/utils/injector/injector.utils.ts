import { DIToken } from '../../models/di-token/di-token.model';
import type { FactoryProvider } from '../../types/factory-provider.type';
import type { InjectOptions } from '../../types/inject-options.type';
import type { OptionalInjectOptions } from '../../types/optional-inject-options.type';
import type { Provider } from '../../types/provider.type';
import type { ProviderRecord } from '../../types/provider-record.type';
import type { ProvidersOf } from '../../types/providers-of.type';
import type { Token } from '../../types/token.type';

/**
 * The flag of an injection whose value is `undefined` when no provider gives the token, instead of an error.
 */
export const OPTIONAL = 1;

/**
 * The flag of an injection looking only at the providers of the node it starts from.
 */
export const SELF = 2;

/**
 * The flag of an injection starting from the parent of the node.
 */
export const SKIP_SELF = 4;

/**
 * The `nodeType` of a document.
 */
const DOCUMENT_NODE = 9;

/**
 * The `nodeType` of a document fragment, a shadow root included.
 */
const DOCUMENT_FRAGMENT_NODE = 11;

/**
 * The value of a provider not created yet, in the state of a node (see {@link STATES}).
 */
const NOT_CREATED = Symbol('not created');

/**
 * The value of a provider being created, in the state of a node or among the values of a root: found again while it
 * is created, it tells a circular dependency.
 */
const CREATING = Symbol('creating');

/**
 * What a node or a root gives for a token it has no provider of.
 */
const NOT_FOUND = Symbol('not found');

/**
 * The state of the nodes whose providers gave a value, or which received providers of their own (see {@link provide}):
 * the providers, then the value each one created, in the same order, {@link NOT_CREATED} until the first injection of
 * its token.
 *
 * N.B. Deliberate, to save memory: one array of the exact length per node, the providers in its first slot, instead of
 * an object holding the list and an array or a `Map` of the values; created only once an injection reaches a provider of
 * the node, since most of the nodes, the elements whose class declares providers included, never give a value. Do not
 * create it with the element, nor make it an object.
 */
const STATES = new WeakMap<object, unknown[]>();

/**
 * The providers the elements of a class declare (see `@Providers`), the ones of its parent classes first, `null` for a
 * class declaring none: set by the decorator, and for any other class the first time an injection passes by one of its
 * elements, from its parent class.
 *
 * N.B. Deliberate: the providers belong to the class, shared by its elements, and an element holds nothing until a
 * value of its providers is injected (see {@link STATES}). Do not register the elements in their constructor.
 */
const CLASS_PROVIDERS = new WeakMap<object, readonly Provider[] | null>();

/**
 * The classes the root creates when no provider gives them (see `@Injectable`).
 */
const ROOT_CLASSES = new WeakSet<object>();

/**
 * The root of the nodes no document holds, which have no `ownerDocument`: the elements a server constructs out of a
 * page. It stands for their document.
 */
const DETACHED_ROOT = { nodeType: DOCUMENT_NODE, parentNode: null };

/**
 * The providers of the root of every document (see {@link provideRoot}), in the order they are given; `null` while
 * there is none.
 */
let rootProviders: readonly Provider[] | null = null;

/**
 * The values the root of each document created, by token: a server rendering a page in a document of its own, the
 * pages it renders at the same time share none.
 */
let rootValues = new WeakMap<object, Map<Token<unknown>, unknown>>();

/**
 * The node whose providers are creating a value, which {@link inject} looks from; `null` while none is.
 */
let creator: object | null = null;

/**
 * The tokens whose values are being created, the outermost first, which name a circular dependency.
 */
const creating = new Array<Token<unknown>>();

/**
 * Injects the value of a token while a provider creates a value: in a factory, or in the constructor or a field
 * initializer of a class a provider creates. The value is looked up from the node providing the one being created, its
 * own providers included.
 *
 * @template Value - The type of the value.
 * @param token - The token.
 * @param options - `optional: true`.
 * @returns The value, `undefined` when no provider gives the token.
 * @throws When no provider is creating a value.
 *
 * @example
 * ```ts
 * class CartService {
 *   private readonly _api = inject(ApiClient);
 *   private readonly _currency = inject(CURRENCY, { optional: true });
 * }
 * ```
 */
export function inject<Value>(token: Token<Value>, options: OptionalInjectOptions): Value | undefined;
/**
 * Injects the value of a token while a provider creates a value: in a factory, or in the constructor or a field
 * initializer of a class a provider creates. The value is looked up from the node providing the one being created, its
 * own providers included.
 *
 * @template Value - The type of the value.
 * @param token - The token.
 * @param options - How the value is looked up.
 * @returns The value.
 * @throws When no provider is creating a value, or no provider gives the token.
 */
export function inject<Value>(token: Token<Value>, options?: InjectOptions): Value;
/**
 * Injects the value of a token into a node, looking it up from the node: its own providers, then the ones of its
 * ancestors, through the shadow roots up to their hosts, then the root of its document. An element that cannot use
 * `@Inject` calls it once connected, and so does one whose providers are declared by an ancestor defined after it, once
 * the ancestor is defined.
 *
 * @template Value - The type of the value.
 * @param node - The node, connected.
 * @param token - The token.
 * @param options - `optional: true`, and how the value is looked up.
 * @returns The value, `undefined` when no provider gives the token.
 * @throws When the node is not connected.
 *
 * @example
 * ```ts
 * customElements.whenDefined('shop-page').then(() => this.cart = inject(this, CartService));
 * ```
 */
export function inject<Value>(node: Node, token: Token<Value>, options: OptionalInjectOptions): Value | undefined;
/**
 * Injects the value of a token into a node, looking it up from the node: its own providers, then the ones of its
 * ancestors, through the shadow roots up to their hosts, then the root of its document. An element that cannot use
 * `@Inject` calls it once connected, and so does one whose providers are declared by an ancestor defined after it, once
 * the ancestor is defined.
 *
 * @template Value - The type of the value.
 * @param node - The node, connected.
 * @param token - The token.
 * @param options - How the value is looked up.
 * @returns The value.
 * @throws When the node is not connected, or no provider gives the token.
 */
export function inject<Value>(node: Node, token: Token<Value>, options?: InjectOptions): Value;
export function inject(first: Node | Token<unknown>, second?: Token<unknown> | InjectOptions, third?: InjectOptions): unknown {
  if (typeof first !== 'function' && !(first instanceof DIToken)) {
    return injectInto(first, second as Token<unknown>, toFlags(third));
  }

  if (!creator) {
    throw new Error(`inject(${nameOf(first)}) is called while no provider creates a value: call it in a factory, or in the constructor or a field initializer of a class a provider creates; an element injects with @Inject, or with inject(element, token) once connected`);
  }

  return lookup(creator, first, toFlags(second as InjectOptions | undefined));
}

/**
 * Gives providers to a node, besides the ones its class declares (see `@Providers`): the values of the ones given last
 * win for the same token. Its values already created are kept.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param node - The node.
 * @param providers - The providers.
 * @throws A `TypeError` for a provider that is neither a class nor an object with a token and one of `value`, `class`,
 *   `factory` and `existing`.
 *
 * @example
 * ```ts
 * provide(document.body, [{ token: API_URL, value: '/api' }]);
 * ```
 */
export function provide<const Values extends readonly unknown[]>(node: Node, providers: ProvidersOf<Values>): void {
  const added = providers as readonly Provider[];
  checkProviders(added);
  const state = STATES.get(node);
  const current = state ? state[0] as readonly Provider[] : classProvidersOf(node.constructor);
  const extended = createState(current ? current.concat(added) : added);
  if (state) {
    for (let i = 1; i < state.length; i++) {
      extended[i] = state[i];
    }
  }

  STATES.set(node, extended);
}

/**
 * Gives providers to the root of every document, which gives their values when no node does: the providers given last
 * win for the same token. Call it before the values are injected, as an application starts: a value the root of a
 * document already created is kept.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param providers - The providers.
 * @throws A `TypeError` for a provider that is neither a class nor an object with a token and one of `value`, `class`,
 *   `factory` and `existing`.
 *
 * @example
 * ```ts
 * provideRoot([{ token: API_URL, value: 'https://api.example.com' }, { token: Logger, class: ConsoleLogger }]);
 * ```
 */
export function provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): void {
  const added = providers as readonly Provider[];
  checkProviders(added);
  rootProviders = rootProviders ? rootProviders.concat(added) : added;
}

/**
 * Removes the providers given to the root (see {@link provideRoot}) and forgets the values the roots of the documents
 * created, without disposing of them (see {@link disposeProviders}): what a test calls once it is over.
 */
export function resetRoot(): void {
  rootProviders = null;
  rootValues = new WeakMap();
}

/**
 * Disposes of the values the providers of a node created, calling their `[Symbol.dispose]()`, and forgets them: the
 * next injection creates them again. For a document, the values its root created too. The values a provider received
 * (`value`) or took from another token (`existing`) are not disposed of.
 *
 * A Xaendar component calls it in its `onDestroy`; any other element when it knows it will not be used again, since
 * an element disconnected may be moved and connected again.
 *
 * @param node - The node.
 * @throws What a `[Symbol.dispose]()` throws, once every value is disposed of: an `AggregateError` when several throw.
 */
export function disposeProviders(node: Node): void {
  let errors: unknown[] | undefined;
  const state = STATES.get(node);
  if (state) {
    const providers = state[0] as readonly Provider[];
    for (let i = state.length - 1; i > 0; i--) {
      const value = state[i];
      state[i] = NOT_CREATED;
      if (createsValue(providers[i - 1])) {
        errors = disposeValue(value, errors);
      }
    }
  }

  const values = rootValues.get(node);
  if (values) {
    rootValues.delete(node);
    for (const [token, value] of values) {
      // The provider of a value of the root is removed only by resetRoot, which forgets the values too
      if (createsValue(rootProviderOf(token) as Provider)) {
        errors = disposeValue(value, errors);
      }
    }
  }

  if (errors) {
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Disposing of the values of the providers failed');
  }
}

/**
 * Declares the providers of the elements of a class (see `@Providers`), after the ones of its parent classes.
 *
 * @param target - The class.
 * @param providers - The providers.
 * @throws A `TypeError` for a provider that is neither a class nor an object with a token and one of `value`, `class`,
 *   `factory` and `existing`.
 */
export function defineClassProviders(target: object, providers: readonly Provider[]): void {
  checkProviders(providers);
  const inherited = classProvidersOf(Object.getPrototypeOf(target));
  CLASS_PROVIDERS.set(target, inherited ? inherited.concat(providers) : providers);
}

/**
 * Declares a class the root creates when no provider gives it (see `@Injectable`).
 *
 * @param target - The class.
 */
export function defineRootClass(target: object): void {
  ROOT_CLASSES.add(target);
}

/**
 * Converts the options of an injection into its flags.
 *
 * @param options - The options.
 * @returns The flags: {@link OPTIONAL}, {@link SELF} and {@link SKIP_SELF}.
 */
export function toFlags(options: InjectOptions | undefined): number {
  return options ? (options.optional ? OPTIONAL : 0) | (options.self ? SELF : 0) | (options.skipSelf ? SKIP_SELF : 0) : 0;
}

/**
 * Injects the value of a token into a node (see {@link inject}).
 *
 * @param node - The node.
 * @param token - The token.
 * @param flags - How the value is looked up (see {@link toFlags}).
 * @returns The value, `undefined` for an optional one no provider gives.
 * @throws When the node is not connected: its tree is not the one its providers are in yet, and a value of the root
 *   would be kept. When no provider gives a token that is not optional.
 */
export function injectInto(node: object, token: Token<unknown>, flags: number): unknown {
  if ((node as Node).isConnected === false) {
    throw new Error(`${describe(node)} injects ${nameOf(token)} before being connected: the providers are found above it, once it is in its tree`);
  }

  return lookup(node, token, flags);
}

/**
 * Looks up the value of a token from a node: its own providers, then the ones of its ancestors, through the shadow roots
 * up to their hosts, then the root of its document (see {@link rootOf}).
 *
 * @param node - The node.
 * @param token - The token.
 * @param flags - How the value is looked up (see {@link toFlags}).
 * @returns The value, `undefined` for an optional one no provider gives.
 * @throws When no provider gives a token that is not optional, or when its value depends on itself.
 */
function lookup(node: object, token: Token<unknown>, flags: number): unknown {
  const start = flags & SKIP_SELF ? parentOf(node) : node;
  if (flags & SELF) {
    const value = start ? findIn(start, token) : NOT_FOUND;
    return value === NOT_FOUND ? notFound(node, token, flags) : value;
  }

  let top = node;
  for (let current = start; current; current = parentOf(current)) {
    const value = findIn(current, token);
    if (value !== NOT_FOUND) {
      return value;
    }

    top = current;
  }

  const value = findInRoot(rootOf(top), token);
  return value === NOT_FOUND ? notFound(node, token, flags) : value;
}

/**
 * Gives the value of a token among the providers of a node, creating it the first time.
 *
 * @param node - The node.
 * @param token - The token.
 * @returns The value, {@link NOT_FOUND} when the node has no provider of the token.
 * @throws When its value depends on itself, and what creating it throws.
 */
function findIn(node: object, token: Token<unknown>): unknown {
  let state = STATES.get(node);
  const providers = state ? state[0] as readonly Provider[] : classProvidersOf(node.constructor);
  if (!providers) {
    return NOT_FOUND;
  }

  const index = indexOfToken(providers, token);
  if (index === -1) {
    return NOT_FOUND;
  }

  if (!state) {
    state = createState(providers);
    STATES.set(node, state);
  }

  const slot = index + 1;
  const value = state[slot];
  if (value === CREATING) {
    return throwCircular(token);
  }

  if (value !== NOT_CREATED) {
    return value;
  }

  state[slot] = CREATING;
  try {
    const created = create(node, providers[index], token);
    state[slot] = created;
    return created;
  } catch (error) {
    state[slot] = NOT_CREATED;
    throw error;
  }
}

/**
 * Gives the value of a token at the root of a document, creating it the first time: the providers given to the root,
 * then the factory of a `DIToken`, then a class declared `@Injectable({ root: true })`.
 *
 * @param root - The document.
 * @param token - The token.
 * @returns The value, {@link NOT_FOUND} when the root has no provider of the token.
 * @throws When its value depends on itself, and what creating it throws.
 */
function findInRoot(root: object, token: Token<unknown>): unknown {
  let values = rootValues.get(root);
  if (values?.has(token)) {
    const value = values.get(token);
    return value === CREATING ? throwCircular(token) : value;
  }

  const provider = rootProviderOf(token);
  if (!provider) {
    return NOT_FOUND;
  }

  if (!values) {
    values = new Map();
    rootValues.set(root, values);
  }

  values.set(token, CREATING);
  try {
    const created = create(root, provider, token);
    values.set(token, created);
    return created;
  } catch (error) {
    values.delete(token);
    throw error;
  }
}

/**
 * Finds the provider of a token at the root (see {@link findInRoot}).
 *
 * N.B. The factory of a `DIToken` is the token itself, which holds it as a `FactoryProvider` does: no provider object
 * is created for it. Do not wrap it.
 *
 * @param token - The token.
 * @returns The provider, `null` when there is none.
 */
function rootProviderOf(token: Token<unknown>): Provider | null {
  if (rootProviders) {
    const index = indexOfToken(rootProviders, token);
    if (index !== -1) {
      return rootProviders[index];
    }
  }

  if (token instanceof DIToken) {
    return token.factory ? token as unknown as FactoryProvider<unknown> : null;
  }

  return ROOT_CLASSES.has(token) ? token as new () => unknown : null;
}

/**
 * Creates the value of a provider: a value received as it is; any other one with the node as the one {@link inject}
 * looks from.
 *
 * @param owner - The node providing the value, or the document for the root.
 * @param provider - The provider.
 * @param token - The token being created, which names a circular dependency.
 * @returns The value.
 * @throws What the class, the factory or the lookup of the existing token throws.
 */
function create(owner: object, provider: Provider, token: Token<unknown>): unknown {
  const record = provider as ProviderRecord;
  if (typeof provider !== 'function' && 'value' in record) {
    return record.value;
  }

  const previous = creator;
  creator = owner;
  creating.push(token);
  try {
    if (typeof provider === 'function') {
      return new provider();
    }

    if (record.existing !== undefined) {
      return lookup(owner, record.existing, 0);
    }

    // A provider is checked when it is given: it holds a class or a factory
    return record.class ? new record.class() : (record.factory as FactoryProvider<unknown>['factory'])(owner as Node);
  } finally {
    creator = previous;
    creating.pop();
  }
}

/**
 * Throws the error of a circular dependency, naming the tokens being created from the one depending on itself.
 *
 * @param token - The token whose value depends on itself.
 * @returns Nothing: it throws.
 * @throws Always.
 */
function throwCircular(token: Token<unknown>): never {
  const chain = creating.slice(creating.lastIndexOf(token)).concat(token);
  throw new Error(`Circular dependency: ${chain.map(nameOf).join(' → ')}`);
}

/**
 * Throws the error of a token no provider gives, unless the injection is optional. It tells the first ancestor of the
 * node that is a custom element not defined yet, whose providers may be the ones missing.
 *
 * @param node - The node the value is injected into.
 * @param token - The token.
 * @param flags - How the value is looked up (see {@link toFlags}).
 * @returns `undefined` for an optional injection.
 * @throws For one that is not.
 */
function notFound(node: object, token: Token<unknown>, flags: number): undefined {
  if (flags & OPTIONAL) {
    return undefined;
  }

  const pending = findUndefinedAncestor(node);
  const hint = pending ? `: <${pending}>, above it, is not defined yet, and once it is the value can be injected with inject(node, token)` : '';
  throw new Error(`No provider of ${nameOf(token)} for ${describe(node)}${hint}`);
}

/**
 * Finds the first ancestor of a node that is a custom element not defined yet in its registry.
 *
 * @param node - The node.
 * @returns The tag name of the ancestor, `undefined` when there is none.
 */
function findUndefinedAncestor(node: object): string | undefined {
  for (let current = parentOf(node); current; current = parentOf(current)) {
    const element = current as Element & { customElementRegistry?: CustomElementRegistry | null };
    const { localName } = element;
    if (localName?.includes('-') && !(element.customElementRegistry ?? globalThis.customElements)?.get(localName)) {
      return localName;
    }
  }

  return undefined;
}

/**
 * Gives the node the lookup goes on from: the parent of a node, the host of a shadow root.
 *
 * N.B. The parent in the tree the node is declared in, not the slot showing it: an element projected into a component
 * finds the providers of the component, not the ones of the elements around the slot in its shadow root.
 *
 * @param node - The node.
 * @returns The node, `null` at the top of a tree.
 */
function parentOf(node: object): object | null {
  const { parentNode, nodeType } = node as Node;
  return parentNode ?? (nodeType === DOCUMENT_FRAGMENT_NODE ? (node as ShadowRoot).host ?? null : null);
}

/**
 * Gives the root of the node at the top of a tree: the document itself, the document of a node out of it, or the root
 * of the nodes without a document.
 *
 * @param top - The node at the top of the tree.
 * @returns The root.
 */
function rootOf(top: object): object {
  return (top as Node).nodeType === DOCUMENT_NODE ? top : (top as Node).ownerDocument ?? DETACHED_ROOT;
}

/**
 * Gives the providers the elements of a class declare, the ones of its parent classes included, remembering them for
 * the class.
 *
 * @param target - The class, anything else for a node without one.
 * @returns The providers, `null` when the class declares none.
 */
function classProvidersOf(target: unknown): readonly Provider[] | null {
  if (typeof target !== 'function') {
    return null;
  }

  let providers = CLASS_PROVIDERS.get(target);
  if (providers === undefined) {
    providers = classProvidersOf(Object.getPrototypeOf(target));
    CLASS_PROVIDERS.set(target, providers);
  }

  return providers;
}

/**
 * Finds the last provider of a token in a list: the one given last wins.
 *
 * @param providers - The providers.
 * @param token - The token.
 * @returns The index of the provider, `-1` when there is none.
 */
function indexOfToken(providers: readonly Provider[], token: Token<unknown>): number {
  for (let i = providers.length - 1; i >= 0; i--) {
    const provider = providers[i];
    if ((typeof provider === 'function' ? provider : provider.token) === token) {
      return i;
    }
  }

  return -1;
}

/**
 * Creates the state of a node (see {@link STATES}).
 *
 * @param providers - The providers of the node.
 * @returns The state, of the exact length, no value created.
 */
function createState(providers: readonly Provider[]): unknown[] {
  const state = new Array<unknown>(providers.length + 1).fill(NOT_CREATED);
  state[0] = providers;
  return state;
}

/**
 * Tells whether a provider creates its value, which is then its own to dispose of: a class, or a factory, not a value
 * received nor one taken from another token.
 *
 * @param provider - The provider.
 * @returns `true` when it creates its value.
 */
function createsValue(provider: Provider): boolean {
  return typeof provider === 'function' || (!('value' in provider) && (provider as ProviderRecord).existing === undefined);
}

/**
 * Disposes of a value holding a `[Symbol.dispose]()`, collecting what it throws.
 *
 * @param value - The value.
 * @param errors - The errors thrown so far, `undefined` while none is.
 * @returns The errors thrown so far, with the one thrown now.
 */
function disposeValue(value: unknown, errors: unknown[] | undefined): unknown[] | undefined {
  const dispose = (value as Partial<Disposable> | null | undefined)?.[Symbol.dispose];
  if (typeof dispose === 'function') {
    try {
      dispose.call(value);
    } catch (error) {
      return errors ? errors.concat([error]) : [error];
    }
  }

  return errors;
}

/**
 * Checks providers: each one is a class, or an object with a token and exactly one of `value`, `class`, `factory` and
 * `existing`.
 *
 * @param providers - The providers.
 * @throws A `TypeError` for one that is not.
 */
function checkProviders(providers: readonly Provider[]): void {
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i] as Provider | null;
    if (typeof provider !== 'function' && !isProviderRecord(provider)) {
      throw new TypeError(`The provider at index ${i} is neither a class nor an object with a token and one of value, class, factory and existing`);
    }
  }
}

/**
 * Tells whether a provider given as an object has a token and exactly one of `value`, `class`, `factory` and
 * `existing`.
 *
 * @param record - The provider, `null` or `undefined` for a hole in the list.
 * @returns `true` when it does.
 */
function isProviderRecord(record: ProviderRecord | null | undefined): boolean {
  return !!record?.token && Number('value' in record) + Number(record.class !== undefined) + Number(record.factory !== undefined) + Number(record.existing !== undefined) === 1;
}

/**
 * Names a token, as the errors do.
 *
 * @param token - The token.
 * @returns The name.
 */
function nameOf(token: Token<unknown>): string {
  return token instanceof DIToken ? String(token) : token.name;
}

/**
 * Names a node, as the errors do.
 *
 * @param node - The node.
 * @returns `<tag-name>` for an element, `the document` for a document, `the node` for anything else.
 */
function describe(node: object): string {
  const { localName, nodeType } = node as Element;
  if (localName) {
    return `<${localName}>`;
  }

  return nodeType === DOCUMENT_NODE ? 'the document' : 'the node';
}
