import { DIToken } from '../../models/di-token/di-token.model';
import type { GivenProvider } from '../../types/given-provider.type';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectOptions } from '../../types/inject-options.type';
import type { InjectionNode } from '../../types/injection-node.type';
import type { MergeInjectOptions } from '../../types/merge-inject-options.type';
import type { OptionalInjectOptions } from '../../types/optional-inject-options.type';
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
 * The flag of an injection merging the values of every level into one array.
 */
export const MERGE = 8;

/**
 * The `nodeType` of a document.
 */
const DOCUMENT_NODE = 9;

/**
 * The `nodeType` of a document fragment, a shadow root included.
 */
const DOCUMENT_FRAGMENT_NODE = 11;

/**
 * The value of a provider not created yet, in the state of a node (see {@link STATE}).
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
 * The key of the values the providers of a node created, kept in a property of the node: the value itself for a node
 * with a single provider, of a token that is not multiple, else an array of the exact length holding the value of each
 * provider, in their order, {@link NOT_CREATED} until the first injection of its token, then the array of each
 * multiple token the providers give, in the order the tokens first appear (see {@link multipleSlotOf}). `undefined`
 * while nothing was created.
 *
 * N.B. Deliberate, to save memory: a property of the node, set only once an injection reaches a provider of the node,
 * since most of the nodes, the elements whose class declares providers included, never give a value; the value alone,
 * without an array, for the many nodes with a single provider; the providers read from the class, not kept per node.
 * Measured with 100 000 nodes: a `WeakMap` from the nodes to their states cost about 70 bytes more per node, an array
 * for a single value about 50, a `Map` of the arrays of the multiple tokens about 250. Do not move the values to a
 * `WeakMap`, nor wrap a single value, nor create them with the element.
 */
export const STATE = Symbol('state');

/**
 * The key of the providers a node received one by one (see {@link provide}), after the ones of its class: only the
 * nodes that received some hold it.
 */
export const PROVIDERS = Symbol('providers');

/**
 * The key of how many of the initializers of a node ran (see {@link provideInitializer}), in the order of their list:
 * set only on a node holding some, the first time a lookup looks at its providers.
 */
export const INITIALIZED = Symbol('initialized');

/**
 * The value of a provider that created `undefined`, kept so that it is told from a value not created yet.
 */
const UNDEFINED = Symbol('undefined');

/**
 * The providers the elements of a class declare (see `@Provide`), the ones of its parent classes first, `null` for a
 * class declaring none: set by the decorator, and for any other class the first time an injection passes by one of its
 * elements, from its parent class.
 *
 * N.B. Deliberate: the providers belong to the class, shared by its elements, and an element holds nothing until a
 * value of its providers is injected (see {@link STATE}). Do not register the elements in their constructor.
 */
const CLASS_PROVIDERS = new WeakMap<object, readonly GivenProvider[] | null>();

/**
 * The initializers given with each list of providers of a class, of a node or of the root (see
 * {@link provideInitializer}), in their order, the ones of the parent classes or of the class of the node first: taken
 * out of the list when it is given, so that a lookup never meets them among the providers of the tokens.
 *
 * N.B. Deliberate: keyed by the list of providers a lookup already holds, so that a node needs nothing more to find its
 * initializers, and a node without initializers costs a lookup in this map at most. An initializer is not a provider:
 * it has no token, gives no value, and runs once whatever happens next. Do not put it back among the providers.
 */
const INITIALIZERS = new WeakMap<readonly GivenProvider[], readonly InitializerProvider[]>();

/**
 * The classes the root creates when no provider gives them (see `@ProvideIn`).
 */
const ROOT_CLASSES = new WeakSet<object>();

/**
 * The root of the nodes no document holds, which have no `ownerDocument`: the elements a server constructs out of a
 * page. It stands for their document.
 */
const DETACHED_ROOT: InjectionNode = { nodeType: DOCUMENT_NODE, parentNode: null };

/**
 * The providers of the root of every document (see {@link provideRoot}), in the order they are given; `null` while
 * there is none.
 */
let rootProviders: readonly GivenProvider[] | null = null;

/**
 * The values the root of each document created, by token: a server rendering a page in a document of its own, the
 * pages it renders at the same time share none.
 */
let rootValues = new WeakMap<InjectionNode, Map<Token<unknown>, unknown>>();

/**
 * How many of the initializers of the root ran for each document (see {@link provideInitializer}).
 */
let rootInitialized = new WeakMap<InjectionNode, number>();

/**
 * The node whose providers are creating a value, which {@link inject} looks from; `null` while none is.
 */
let creator: InjectionNode | null = null;

/**
 * The values of the levels the merges running collected (see {@link lookupMerged}), the ones of the outermost merge
 * first: a value created meanwhile can merge too, above them.
 *
 * N.B. Deliberate, to save memory: one array of the module, emptied down to where each merge started, instead of an
 * array per merge holding its levels, which every injection with `merge` allocated and dropped, then copied into the
 * result. The result has the exact length. Do not allocate one per merge.
 */
const mergedLevels = new Array<unknown>();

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
export function inject<Value extends readonly unknown[]>(token: Token<Value>, options: MergeInjectOptions): Value;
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
export function inject<Value>(token: Token<Value>, options?: InjectOptions & { readonly merge?: false }): Value;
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
export function inject<Value extends readonly unknown[]>(node: Node, token: Token<Value>, options: MergeInjectOptions): Value;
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
export function inject<Value>(node: Node, token: Token<Value>, options?: InjectOptions & { readonly merge?: false }): Value;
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
 * Gives providers to a node, besides the ones its class declares (see `@Provide`): the values of the ones given last
 * win for the same token. Its values already created are kept.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param node - The node.
 * @param providers - The providers.
 * @throws A `TypeError` for a provider that is neither a class, an object with a token and one of `value`,
 *   `class`, `factory` and `existing`, nor an initializer.
 *
 * @example
 * ```ts
 * provide(document.body, [{ token: API_URL, value: '/api' }]);
 * ```
 */
export function provide<const Values extends readonly unknown[]>(node: Node, providers: ProvidersOf<Values>): void {
  const target: InjectionNode = node;
  const current = providersOf(target);
  const merged = mergeProviders(current, providers);
  target[PROVIDERS] = merged;
  const previous = target[STATE];
  if (!current || previous === undefined || merged.length === current.length) {
    return;
  }

  // The values created keep their places; the arrays of the multiple tokens are collected again
  const state = createState(merged);
  if (holdsOne(current)) {
    state[0] = previous;
  } else {
    for (let i = 0; i < current.length; i++) {
      state[i] = (previous as unknown[])[i];
    }
  }

  target[STATE] = state;
}

/**
 * Gives providers to the root of every document, which gives their values when no node does: the providers given last
 * win for the same token. Call it before the values are injected, as an application starts: a value the root of a
 * document already created is kept.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param providers - The providers.
 * @throws A `TypeError` for a provider that is neither a class, an object with a token and one of `value`,
 *   `class`, `factory` and `existing`, nor an initializer.
 *
 * @example
 * ```ts
 * provideRoot([{ token: API_URL, value: 'https://api.example.com' }, { token: Logger, class: ConsoleLogger }]);
 * ```
 */
export function provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): void {
  rootProviders = mergeProviders(rootProviders, providers);
}

/**
 * Creates an initializer, given among the providers of a class (see `@Provide`), of a node (see {@link provide}) or of
 * the root (see {@link provideRoot}): a callback setting up what the providers create, which can call {@link inject}
 * as a factory does. It is not a provider: it has no token and gives no value.
 *
 * The initializers of a node run the first time a lookup looks at its providers, for whatever token, before it goes
 * on; the ones of the root once per document, the first time a lookup reaches it. Each one runs once and never again,
 * one after the other in the order of the list, the ones of the parent classes first: neither the lookups they make nor
 * {@link disposeProviders} run them again. The ones given to a node or to the root afterwards run at the next lookup.
 * What one throws goes to the lookup that ran it, and the ones after it run at the next lookup.
 *
 * @param initializer - The callback. It receives the node providing it: the element declaring it, or the document at
 *   the root. It runs synchronously: what it returns is ignored.
 * @returns The initializer.
 *
 * @example
 * ```ts
 * provideRoot([
 *   RouterService,
 *   I18nService,
 *   provideInitializer(() => inject(RouterService).listen()),
 *   provideInitializer(() => inject(I18nService).use(navigator.language))
 * ]);
 * ```
 */
export function provideInitializer(initializer: (owner: Node) => void): InitializerProvider {
  return { initializer };
}

/**
 * Removes the providers and the initializers given to the root (see {@link provideRoot}) and forgets the values the
 * roots of the documents created and the initializers they ran, without disposing of the values (see {@link disposeProviders}): what a test calls once it is over.
 */
export function resetRoot(): void {
  rootProviders = null;
  rootValues = new WeakMap();
  rootInitialized = new WeakMap();
}

/**
 * Disposes of the values the providers of a node created, calling their `[Symbol.dispose]()`, and forgets them: the
 * next injection creates them again. For a document, the values its root created too. The initializers that ran do not
 * run again (see {@link provideInitializer}). The values a provider received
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
  const target: InjectionNode = node;
  const state = target[STATE];
  if (state !== undefined) {
    // A node holding values holds providers
    const providers = providersOf(target) as readonly GivenProvider[];
    if (holdsOne(providers)) {
      target[STATE] = undefined;
      if (createsValue(providers[0])) {
        errors = disposeValue(state, errors);
      }
    } else {
      const values = state as unknown[];
      for (let i = values.length - 1; i >= 0; i--) {
        const value = values[i];
        values[i] = NOT_CREATED;
        // The arrays of the multiple tokens follow the values: their elements are disposed of in their own slots
        if (i < providers.length && createsValue(providers[i])) {
          errors = disposeValue(value, errors);
        }
      }
    }
  }

  const values = rootValues.get(node);
  if (values) {
    rootValues.delete(node);
    for (const [token, value] of values) {
      errors = disposeRootValue(token, value, errors);
    }
  }

  if (errors) {
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Disposing of the values of the providers failed');
  }
}

/**
 * Declares the providers and the initializers of the elements of a class (see `@Provide`), after the ones of its parent
 * classes.
 *
 * @param target - The class.
 * @param providers - The providers and the initializers.
 * @throws A `TypeError` for a provider that is neither a class, an object with a token and one of `value`,
 *   `class`, `factory` and `existing`, nor an initializer.
 */
export function defineClassProviders(target: object, providers: readonly (GivenProvider | InitializerProvider)[]): void {
  CLASS_PROVIDERS.set(target, mergeProviders(classProvidersOf(Object.getPrototypeOf(target)), providers));
}

/**
 * Declares a class the root creates when no provider gives it (see `@ProvideIn`).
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
 * @returns The flags: {@link OPTIONAL}, {@link SELF}, {@link SKIP_SELF} and {@link MERGE}.
 */
export function toFlags(options: InjectOptions | undefined): number {
  return options ? (options.optional ? OPTIONAL : 0) | (options.self ? SELF : 0) | (options.skipSelf ? SKIP_SELF : 0) | (options.merge ? MERGE : 0) : 0;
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
export function injectInto(node: InjectionNode, token: Token<unknown>, flags: number): unknown {
  if (node.isConnected === false) {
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
function lookup(node: InjectionNode, token: Token<unknown>, flags: number): unknown {
  if (flags & MERGE) {
    return lookupMerged(node, token, flags);
  }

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
function findIn(node: InjectionNode, token: Token<unknown>): unknown {
  const providers = providersOf(node);
  if (!providers) {
    return NOT_FOUND;
  }

  const initializers = INITIALIZERS.get(providers);
  if (initializers) {
    initializeNode(node, initializers);
  }

  const index = indexOfToken(providers, token);
  if (index === -1) {
    return NOT_FOUND;
  }

  return isMultiple(providers[index], token) ? collectIn(node, providers, token) : valueIn(node, providers, index, token);
}

/**
 * Gives the value of a provider of a node, creating it the first time.
 *
 * @param node - The node.
 * @param providers - The providers of the node.
 * @param index - The index of the provider among the providers of the node.
 * @param token - The token, which names a circular dependency.
 * @returns The value.
 * @throws When the value depends on itself, and what creating it throws.
 */
function valueIn(node: InjectionNode, providers: readonly GivenProvider[], index: number, token: Token<unknown>): unknown {
  const state = holdsOne(providers) ? undefined : stateIn(node, providers);
  const value = state ? state[index] : node[STATE];
  if (value === CREATING) {
    return throwCircular(token);
  }

  if (value !== NOT_CREATED && value !== undefined) {
    return value === UNDEFINED ? undefined : value;
  }

  writeValue(node, state, index, CREATING);
  try {
    const created = create(node, providers[index], token);
    writeValue(node, state, index, created === undefined ? UNDEFINED : created);
    return created;
  } catch (error) {
    writeValue(node, state, index, NOT_CREATED);
    throw error;
  }
}

/**
 * Gives the array of a multiple token a node gives: the value of each of its providers of the token, in their order,
 * each created the first time.
 *
 * @param node - The node.
 * @param providers - The providers of the node.
 * @param token - The token.
 * @returns The array, frozen and kept in the state, the same for every injection, until the node gets new providers or
 *   disposes of them.
 * @throws When a value depends on itself, and what creating one throws.
 */
function collectIn(node: InjectionNode, providers: readonly GivenProvider[], token: Token<unknown>): readonly unknown[] {
  const state = stateIn(node, providers);
  const slot = multipleSlotOf(providers, token);
  const collected = state[slot];
  if (collected !== NOT_CREATED) {
    return collected as readonly unknown[];
  }

  const values = new Array<unknown>(countOfToken(providers, token));
  let next = 0;
  for (let i = 0; i < providers.length; i++) {
    if (tokenOf(providers[i]) === token) {
      values[next++] = valueIn(node, providers, i, token);
    }
  }

  state[slot] = Object.freeze(values);
  return values;
}

/**
 * Runs the initializers of a node that did not run yet (see {@link provideInitializer}), in their order.
 *
 * @param node - The node.
 * @param initializers - The initializers of the node.
 * @throws What an initializer throws: the ones after it run at the next lookup.
 */
function initializeNode(node: InjectionNode, initializers: readonly InitializerProvider[]): void {
  let next = node[INITIALIZED] ?? 0;
  if (next === initializers.length) {
    return;
  }

  // Counted before they run: none runs again, from the lookups they make nor once it threw
  node[INITIALIZED] = initializers.length;
  try {
    for (; next < initializers.length; next++) {
      runInitializer(node, initializers[next]);
    }
  } catch (error) {
    node[INITIALIZED] = next + 1;
    throw error;
  }
}

/**
 * Runs the initializers of the root of a document that did not run yet for it (see {@link provideInitializer}), in
 * their order.
 *
 * @param root - The document.
 * @param initializers - The initializers of the root.
 * @throws What an initializer throws: the ones after it run at the next lookup.
 */
function initializeRoot(root: InjectionNode, initializers: readonly InitializerProvider[]): void {
  let next = rootInitialized.get(root) ?? 0;
  if (next === initializers.length) {
    return;
  }

  // Counted before they run: none runs again, from the lookups they make nor once it threw
  rootInitialized.set(root, initializers.length);
  try {
    for (; next < initializers.length; next++) {
      runInitializer(root, initializers[next]);
    }
  } catch (error) {
    rootInitialized.set(root, next + 1);
    throw error;
  }
}

/**
 * Runs an initializer with the node providing it as the one {@link inject} looks from.
 *
 * @param owner - The node, or the document for the root.
 * @param provider - The initializer.
 * @throws What the initializer throws.
 */
function runInitializer(owner: InjectionNode, provider: InitializerProvider): void {
  const previous = creator;
  creator = owner;
  try {
    // The callback receives the node as the public type says, which is a node of the server DOM on the server
    provider.initializer(owner as Node);
  } finally {
    creator = previous;
  }
}

/**
 * Merges the values of a token every level of a lookup gives, the nodes from the one the search starts from up, then
 * the root, into one array, the farthest first: an array element by element, any other value as one element.
 *
 * @param node - The node.
 * @param token - The token.
 * @param flags - How the value is looked up (see {@link toFlags}): {@link SELF} looks at the node the search starts from
 *   alone, without the root.
 * @returns The array, empty when no level gives the token.
 * @throws When a value depends on itself, and what creating one throws.
 */
function lookupMerged(node: InjectionNode, token: Token<unknown>, flags: number): unknown[] {
  const base = mergedLevels.length;
  let length = 0;
  let top = node;
  try {
    for (let current = flags & SKIP_SELF ? parentOf(node) : node; current; current = flags & SELF ? null : parentOf(current)) {
      const value = findIn(current, token);
      if (value !== NOT_FOUND) {
        mergedLevels.push(value);
        length += Array.isArray(value) ? value.length : 1;
      }

      top = current;
    }

    if (!(flags & SELF)) {
      const value = findInRoot(rootOf(top), token);
      if (value !== NOT_FOUND) {
        mergedLevels.push(value);
        length += Array.isArray(value) ? value.length : 1;
      }
    }

    const merged = new Array<unknown>(length);
    let next = 0;
    for (let i = mergedLevels.length - 1; i >= base; i--) {
      const level = mergedLevels[i];
      if (Array.isArray(level)) {
        for (let j = 0; j < level.length; j++) {
          merged[next++] = level[j];
        }
      } else {
        merged[next++] = level;
      }
    }

    return merged;
  } finally {
    mergedLevels.length = base;
  }
}

/**
 * Gives the value of a token at the root of a document, creating it the first time: the providers given to the root,
 * then the factory of a `DIToken`, then a class declared `@ProvideIn('root')`.
 *
 * @param root - The document.
 * @param token - The token.
 * @returns The value, {@link NOT_FOUND} when the root has no provider of the token.
 * @throws When its value depends on itself, and what creating it throws.
 */
function findInRoot(root: InjectionNode, token: Token<unknown>): unknown {
  const initializers = rootProviders && INITIALIZERS.get(rootProviders);
  if (initializers) {
    initializeRoot(root, initializers);
  }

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
    const multiple = rootMultipleOf(token);
    const created = multiple ? collectAtRoot(root, multiple, token) : create(root, provider, token);
    values.set(token, created);
    return created;
  } catch (error) {
    values.delete(token);
    throw error;
  }
}

/**
 * Creates the array of a multiple token the root gives: the value of each provider of the token given to the root, in
 * their order.
 *
 * @param root - The document.
 * @param providers - The providers of the root.
 * @param token - The token.
 * @returns The array, frozen.
 * @throws What creating a value throws.
 */
function collectAtRoot(root: InjectionNode, providers: readonly GivenProvider[], token: Token<unknown>): readonly unknown[] {
  const values = new Array<unknown>(countOfToken(providers, token));
  let next = 0;
  for (let i = 0; i < providers.length; i++) {
    if (tokenOf(providers[i]) === token) {
      values[next++] = create(root, providers[i], token);
    }
  }

  return Object.freeze(values);
}

/**
 * Gives the providers of the root when they give the elements of a multiple token: the factory of a multiple `DIToken`
 * gives the whole array instead.
 *
 * @param token - The token.
 * @returns The providers of the root, `null` when they do not give the elements of the token.
 */
function rootMultipleOf(token: Token<unknown>): readonly GivenProvider[] | null {
  if (rootProviders) {
    const index = indexOfToken(rootProviders, token);
    if (index !== -1 && isMultiple(rootProviders[index], token)) {
      return rootProviders;
    }
  }

  return null;
}

/**
 * Disposes of a value the root created (see {@link disposeProviders}): each element of a multiple token its provider
 * created, or the value a class or a factory created.
 *
 * N.B. The provider of a value of the root is removed only by `resetRoot`, which forgets the values too: it is always
 * found again.
 *
 * @param token - The token.
 * @param value - The value.
 * @param errors - The errors thrown so far, `undefined` while none is.
 * @returns The errors thrown so far, with the ones thrown now.
 */
function disposeRootValue(token: Token<unknown>, value: unknown, errors: unknown[] | undefined): unknown[] | undefined {
  const providers = rootMultipleOf(token);
  if (!providers) {
    return createsValue(rootProviderOf(token) as GivenProvider | ProviderRecord) ? disposeValue(value, errors) : errors;
  }

  const elements = value as readonly unknown[];
  let next = 0;
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    if (tokenOf(provider) === token) {
      if (createsValue(provider)) {
        errors = disposeValue(elements[next], errors);
      }

      next++;
    }
  }

  return errors;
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
function rootProviderOf(token: Token<unknown>): GivenProvider | ProviderRecord | null {
  if (rootProviders) {
    const index = indexOfToken(rootProviders, token);
    if (index !== -1) {
      return rootProviders[index];
    }
  }

  if (token instanceof DIToken) {
    return token.factory ? token : null;
  }

  // Safe assertion, if root class has the token it is an instance for sure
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
function create(owner: InjectionNode, provider: GivenProvider | ProviderRecord, token: Token<unknown>): unknown {
  if (typeof provider !== 'function' && 'value' in provider) {
    return provider.value;
  }

  const previous = creator;
  creator = owner;
  creating.push(token);
  try {
    if (typeof provider === 'function') {
      return new provider();
    }

    if (provider.existing !== undefined) {
      return lookup(owner, provider.existing, 0);
    }

    /*
      a provider is checked when it is given: it holds a class or a factory; the factory receives the node as the
      public type says, which is a node of the server DOM on the server
    */
    return provider.class ? new provider.class() : (provider.factory as ProviderRecord['factory'] & {})(owner as Node);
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
function notFound(node: InjectionNode, token: Token<unknown>, flags: number): undefined {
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
function findUndefinedAncestor(node: InjectionNode): string | undefined {
  for (let current = parentOf(node); current; current = parentOf(current)) {
    const { localName } = current;
    if (localName?.includes('-') && !(current.customElementRegistry ?? globalThis.customElements)?.get(localName)) {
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
function parentOf(node: InjectionNode): InjectionNode | null {
  const { parentNode, nodeType } = node;
  return parentNode ?? (nodeType === DOCUMENT_FRAGMENT_NODE ? node.host ?? null : null);
}

/**
 * Gives the root of the node at the top of a tree: the document itself, the document of a node out of it, or the root
 * of the nodes without a document.
 *
 * @param top - The node at the top of the tree.
 * @returns The root.
 */
function rootOf(top: InjectionNode): InjectionNode {
  return top.nodeType === DOCUMENT_NODE ? top : top.ownerDocument ?? DETACHED_ROOT;
}

/**
 * Checks the providers given to a class, a node or the root, and adds them after the ones it has, the initializers
 * apart (see {@link INITIALIZERS}).
 *
 * @param current - The providers it has, `null` when it has none.
 * @param given - The providers given, and the initializers among them.
 * @returns The providers it ends up with, without the initializers: a new list.
 * @throws A `TypeError` for an entry that is neither a provider nor an initializer, or for a token given both as
 *   elements and as a whole value.
 */
function mergeProviders(current: readonly GivenProvider[] | null, given: readonly (GivenProvider | InitializerProvider)[]): readonly GivenProvider[] {
  checkProviders(given);
  const providers = new Array<GivenProvider>();
  const initializers = new Array<InitializerProvider>();
  for (const entry of given) {
    if (isInitializer(entry)) {
      initializers.push(entry);
    } else {
      providers.push(entry);
    }
  }

  const merged = current ? current.concat(providers) : providers;
  checkMultiple(merged);
  const inherited = current && INITIALIZERS.get(current);
  if (inherited || initializers.length > 0) {
    INITIALIZERS.set(merged, inherited ? inherited.concat(initializers) : initializers);
  }

  return merged;
}

/**
 * Gives the providers the elements of a class declare, the ones of its parent classes included, remembering them for
 * the class.
 *
 * @param target - The class, anything else for a node without one.
 * @returns The providers, `null` when the class declares none.
 */
function classProvidersOf(target: unknown): readonly GivenProvider[] | null {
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
function indexOfToken(providers: readonly GivenProvider[], token: Token<unknown>): number {
  for (let i = providers.length - 1; i >= 0; i--) {
    if (tokenOf(providers[i]) === token) {
      return i;
    }
  }

  return -1;
}

/**
 * Gives the providers of a node: the ones it received one by one (see {@link provide}), else the ones of its class.
 *
 * @param node - The node.
 * @returns The providers, `null` when it has none.
 */
function providersOf(node: InjectionNode): readonly GivenProvider[] | null {
  return node[PROVIDERS] ?? classProvidersOf(node.constructor);
}

/**
 * Tells whether a node with these providers keeps its value without an array (see {@link STATE}): a single provider,
 * of a token that is not multiple.
 *
 * @param providers - The providers of the node.
 * @returns `true` when it does.
 */
function holdsOne(providers: readonly GivenProvider[]): boolean {
  return providers.length === 1 && !isMultiple(providers[0], tokenOf(providers[0]));
}

/**
 * Gives the array of the values of a node with several providers (see {@link STATE}), creating it the first time.
 *
 * @param node - The node.
 * @param providers - The providers of the node.
 * @returns The array.
 */
function stateIn(node: InjectionNode, providers: readonly GivenProvider[]): unknown[] {
  let state = node[STATE] as unknown[] | undefined;
  if (!state) {
    state = createState(providers);
    node[STATE] = state;
  }

  return state;
}

/**
 * Writes the value of a provider of a node: into the array of its values, or into the node for a single provider.
 *
 * @param node - The node.
 * @param state - The array of the values of the node, `undefined` for a single provider.
 * @param index - The index of the provider.
 * @param value - The value.
 */
function writeValue(node: InjectionNode, state: unknown[] | undefined, index: number, value: unknown): void {
  if (state) {
    state[index] = value;
  } else {
    node[STATE] = value;
  }
}

/**
 * Gives the slot of the state of a node holding the array of a multiple token: after the values, in the order the
 * multiple tokens first appear among the providers.
 *
 * @param providers - The providers of the node.
 * @param token - The multiple token, which one of the providers gives.
 * @returns The index of the slot.
 */
function multipleSlotOf(providers: readonly GivenProvider[], token: Token<unknown>): number {
  let slot = providers.length;
  for (let i = 0; tokenOf(providers[i]) !== token; i++) {
    if (firstOfMultiple(providers, i)) {
      slot++;
    }
  }

  return slot;
}

/**
 * Counts the multiple tokens the providers of a list give, each once.
 *
 * @param providers - The providers.
 * @returns How many there are.
 */
function countMultipleTokens(providers: readonly GivenProvider[]): number {
  let count = 0;
  for (let i = 0; i < providers.length; i++) {
    if (firstOfMultiple(providers, i)) {
      count++;
    }
  }

  return count;
}

/**
 * Tells whether a provider gives an element of a multiple token, and is the first of the list giving that token.
 *
 * @param providers - The providers.
 * @param index - The index of the provider.
 * @returns `true` when it is.
 */
function firstOfMultiple(providers: readonly GivenProvider[], index: number): boolean {
  const token = tokenOf(providers[index]);
  if (!isMultiple(providers[index], token)) {
    return false;
  }

  for (let i = 0; i < index; i++) {
    if (tokenOf(providers[i]) === token) {
      return false;
    }
  }

  return true;
}

/**
 * Counts the providers of a token in a list.
 *
 * @param providers - The providers.
 * @param token - The token.
 * @returns How many give it.
 */
function countOfToken(providers: readonly GivenProvider[], token: Token<unknown>): number {
  let count = 0;
  for (let i = 0; i < providers.length; i++) {
    if (tokenOf(providers[i]) === token) {
      count++;
    }
  }

  return count;
}

/**
 * Gives the token of a provider: a class is its own.
 *
 * @param provider - The provider.
 * @returns The token.
 */
function tokenOf(provider: GivenProvider): Token<unknown> {
  return typeof provider === 'function' ? provider : provider.token;
}

/**
 * Tells whether a provider gives one element of the array its token injects: the token is a multiple `DIToken`, or
 * the provider says `multi: true`.
 *
 * @param provider - The provider.
 * @param token - Its token.
 * @returns `true` when it gives an element.
 */
function isMultiple(provider: GivenProvider, token: Token<unknown>): boolean {
  return typeof provider !== 'function' && ((token instanceof DIToken && token.multi) || provider.multi === true);
}

/**
 * Checks that the providers of each token in a list all give an element of its array, or all give its whole value.
 *
 * @param providers - The providers, the ones a node or the root ends up with.
 * @throws A `TypeError` for a token given both ways.
 */
function checkMultiple(providers: readonly GivenProvider[]): void {
  for (let i = 0; i < providers.length; i++) {
    const token = tokenOf(providers[i]);
    const multiple = isMultiple(providers[i], token);
    for (let j = i + 1; j < providers.length; j++) {
      if (tokenOf(providers[j]) === token && isMultiple(providers[j], token) !== multiple) {
        throw new TypeError(`The providers of ${nameOf(token)} give both elements of its array and its whole value: give multi: true to all of them, or to none`);
      }
    }
  }
}

/**
 * Creates the array of the values of a node with several providers (see {@link STATE}).
 *
 * @param providers - The providers of the node.
 * @returns The state, of the exact length, no value created.
 */
function createState(providers: readonly GivenProvider[]): unknown[] {
  return new Array<unknown>(providers.length + countMultipleTokens(providers)).fill(NOT_CREATED);
}

/**
 * Tells whether a provider creates its value, which is then its own to dispose of: a class, or a factory, not a value
 * received nor one taken from another token.
 *
 * @param provider - The provider.
 * @returns `true` when it creates its value.
 */
function createsValue(provider: GivenProvider | ProviderRecord): boolean {
  return typeof provider === 'function' || (!('value' in provider) && provider.existing === undefined);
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
 * Checks providers: each one is a class, an object with a token and exactly one of `value`, `class`, `factory` and
 * `existing`, or an initializer.
 *
 * @param providers - The providers.
 * @throws A `TypeError` for one that is not.
 */
function checkProviders(providers: readonly (GivenProvider | InitializerProvider)[]): void {
  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    if (typeof provider !== 'function' && !isProviderRecord(provider as ProviderRecord) && !isInitializer(provider)) {
      throw new TypeError(`The provider at index ${i} is neither a class, an object with a token and one of value, class, factory and existing, nor an initializer`);
    }
  }
}

/**
 * Tells whether an entry of a list of providers is an initializer (see {@link provideInitializer}): an object without
 * a token holding the callback.
 *
 * @param entry - The entry, `null` or `undefined` for a hole in the list.
 * @returns `true` when it is.
 */
function isInitializer(entry: GivenProvider | InitializerProvider | null | undefined): entry is InitializerProvider {
  return typeof entry === 'object' && entry !== null && !('token' in entry) && typeof (entry as Partial<InitializerProvider>).initializer === 'function';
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
function describe(node: InjectionNode): string {
  const { localName, nodeType } = node;
  if (localName) {
    return `<${localName}>`;
  }

  return nodeType === DOCUMENT_NODE ? 'the document' : 'the node';
}
