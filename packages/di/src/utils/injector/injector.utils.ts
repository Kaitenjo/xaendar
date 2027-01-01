import { DIToken } from '../../models/di-token/di-token.model';
import type { FixtureProviders } from '../../types/fixture-providers.type';
import type { GivenInitializer } from '../../types/given-initializer.type';
import type { GivenProvider } from '../../types/given-provider.type';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectOptions } from '../../types/inject-options.type';
import type { InjectionNode } from '../../types/injection-node.type';
import type { InjectorLink } from '../../types/injector-link.type';
import type { InjectorProvidersOf } from '../../types/injector-providers-of.type';
import type { Injector } from '../../types/injector.type';
import type { InspectedProvider } from '../../types/inspected-provider.type';
import type { MergeInjectOptions } from '../../types/merge-inject-options.type';
import type { OptionalInjectOptions } from '../../types/optional-inject-options.type';
import type { ProviderFields } from '../../types/provider-fields.type';
import type { ProviderLevel } from '../../types/provider-level.type';
import type { ProviderRecord } from '../../types/provider-record.type';
import type { ProvidersOf } from '../../types/providers-of.type';
import type { Token } from '../../types/token.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { untracked } from '../untracked/untracked.utils';

/**
 * Whether an injector started (see {@link INITIALIZED}): `true` once its initializers are over, `false` once one failed
 * or an injector above failed, never to be called; while some are pending, the promise telling which, never rejected,
 * fulfilled with `undefined` when the injector ends before (see {@link INITIALIZED}), which is no failure.
 */
type Started = boolean | Promise<boolean | undefined>;

/**
 * What differs between the injectors of the nodes and the roots as they start.
 */
type Starts = {
  /**
   * Reads whether the injector of an owner started, `undefined` when it did not.
   */
  readonly get: (owner: InjectionNode) => Started | undefined;
  /**
   * Writes whether it started, `undefined` for one ended, which starts again.
   */
  readonly set: (owner: InjectionNode, started: Started | undefined) => void;
  /**
   * Tells how the injector above is, `undefined` when there is none to wait for. Not there for the roots.
   */
  readonly above?: (owner: InjectionNode) => Started | undefined;
};

/**
 * The properties of a node read whatever the names of the elements of the page (see {@link unshadowed}).
 */
type UnshadowedName = 'isConnected' | 'nodeType' | 'ownerDocument' | 'parentNode';

/**
 * An element as the browser connects and disconnects it, its class declaring its callbacks or not.
 */
type ConnectedElement = {
  connectedCallback?(): void;
  disconnectedCallback?(): void;
};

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
 * The class of the nodes of the DOM, `undefined` where there is none, as on the server.
 */
const NODE = /* @__PURE__ */ (() => typeof Node === 'function' ? Node : undefined)();

/**
 * The accessor giving the parent of a node (see {@link unshadowed}), `undefined` where the DOM has none.
 *
 * N.B. Deliberate, as {@link NODE_TYPE}: a constant found as the module is evaluated. Found at each read, or kept in an
 * object by name, a lookup takes longer than reading the property in WebKit and on the server.
 */
const PARENT_NODE = /* @__PURE__ */ accessorOf('parentNode');

/**
 * The accessor giving the `nodeType` of a node (see {@link unshadowed}), `undefined` where the DOM has none.
 */
const NODE_TYPE = /* @__PURE__ */ accessorOf('nodeType');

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
 * The key telling that the injector of a node started (see {@link startInjector}): set on a node holding initializers
 * as it is connected, before they are called, to whether they are over (see `Started`); `undefined` again once
 * the injector ended: {@link disposeProviders}, or the node removed with initializers still to be called.
 */
export const INITIALIZED = Symbol('initialized');

/**
 * The key of the connection an element of a class waiting for its injectors (see {@link waitForInitializers}) has not
 * forwarded yet to the `connectedCallback` of its class: the promise it waits for, `undefined` once forwarded. Its
 * `disconnectedCallback` is not forwarded either while it is set.
 */
export const DEFERRED = Symbol('deferred');

/**
 * The key of the function making an element which waits for what is above it look there again (see {@link lookAgain}).
 */
export const LOOK_AGAIN = Symbol('look again');

/**
 * The key of the link of the injector out of the DOM given to a node (see {@link provideOn}), set only on such a node:
 * the lookups reaching the node read the injector after the providers of its class (see {@link findLinked}).
 *
 * N.B. Deliberate, to save memory: the link of the injector, shared by every node it is given to, held by the nodes
 * given one only, never by the elements below them nor by the injector, which keeps no node. Do not set it on the other
 * nodes, nor keep the nodes in the injector.
 */
export const LINKED = Symbol('linked');

/**
 * The key of the link an injector out of the DOM shares with the nodes it is given to (see `InjectorLink`), set at the
 * first one: emptied as the injector is disposed of, it unlinks them all.
 */
export const LINK = Symbol('link');

/**
 * What the connection of an element whose own injector ended before it was over waits for (see `readiness`): nothing
 * that settles, since the element connects at its next connection.
 */
const NEVER_READY = /* @__PURE__ */ new Promise<void>(() => undefined);

/**
 * The key of the function, on `globalThis`, starting the injector of a node of a DOM calling no `connectedCallback`, as
 * it enters its tree: `@xaendar/ssr` calls it for the document of each page it renders, then for each element of a
 * component, with the function running each initializer in the runtime of the page (see {@link connected}). Installed
 * once an initializer is created, never in the bundle of the browser (see {@link SERVER}).
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, so that `@xaendar/ssr` starts the injectors without
 * depending on this package, which may not be in the application. Do not import one from the other.
 */
export const CONNECTED = /* @__PURE__ */ Symbol.for('xaendar.connected');

/**
 * The key of the function, on `globalThis`, disposing of what the providers of a node created (see
 * {@link disposeProviders}): `@xaendar/ssr` calls it once a page is written, for each element of a component and for the
 * document of the page, whose components are never destroyed on the server. Installed by what creates a value to dispose
 * of (see {@link installDisposal}), never in the bundle of the browser (see {@link SERVER}).
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, as {@link CONNECTED} is. Do not import one package
 * from the other.
 */
export const DISPOSED = /* @__PURE__ */ Symbol.for('xaendar.disposed');

/**
 * The key of the mark, on `globalThis`, that the server rendering of the development server of `@xaendar/build-tools`
 * sets as it renders its first page: it evaluates the entry of the server again once one of its modules changes, while
 * this module, which did not change (or which Node loads, outside of the modules of Vite), keeps the providers of the
 * root. {@link provideRoot} then replaces them, as the application starting again, instead of throwing. Vite restarting
 * evaluates this module again too, whose functions then replace the ones installed (see {@link installHook}).
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, as {@link CONNECTED} is. Do not import one package
 * from the other.
 */
export const DEV_SERVER = /* @__PURE__ */ Symbol.for('xaendar.devServer');

/**
 * The key under which, in development, `globalThis` holds the copies of this package giving providers on the page (see
 * {@link markCopy}).
 */
const COPIES = /* @__PURE__ */ Symbol.for('xaendar.diCopies');

/**
 * The key of the node a lookup goes on from in place of the parent of an element, on the elements `@xaendar/directives`
 * and `@xaendar/core` add elsewhere in the page to show what a component renders or opens: the holder of a `@@portal`
 * (the place of the element in its template), the dialog of `openDialog` and a component `createComponent` appends out
 * of its owner (their owner). On `globalThis` it is `true` once an element holds it (see {@link ownersGiven}).
 *
 * N.B. Deliberate: a key shared through the registry of the symbols, as {@link CONNECTED} is. Do not import one package
 * from the other.
 */
export const OWNER: unique symbol = /* @__PURE__ */ Symbol.for('xaendar.owner');

/**
 * Runs a function, as the server runs component code in the runtime of its page (see {@link connected}).
 */
type Runner = <Result>(fn: () => Result) => Result;

/**
 * Runs a function at once, where it is called: the browser's way.
 *
 * @param fn - The function.
 * @returns What it returns.
 */
const runDirectly: Runner = fn => fn();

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
 * The initializers given with the list of providers of a class or of the root (see {@link provideInitializer}), in
 * their order, the ones of the parent classes first: taken out of the list when it is given, so that a lookup never
 * meets them among the providers of the tokens.
 *
 * N.B. Deliberate: keyed by the list of providers a lookup already holds, so that a node needs nothing more to find its
 * initializers, and a node without initializers costs a lookup in this map at most. An initializer is not a provider:
 * it has no token and gives no value; it is a callback, called once. Do not put it back among the providers.
 */
const INITIALIZERS = new WeakMap<readonly GivenProvider[], readonly GivenInitializer[]>();

/**
 * What {@link waitForInitializers} gives, told from the other initializers of a class: called among them, it does
 * nothing.
 */
const WAITING: GivenInitializer = { initializer: () => undefined };

/**
 * The connection callbacks of the classes whose elements hold their connection (see {@link holdConnection}), so that a
 * callback of a subclass the browser calls in their place is told. Filled in development alone.
 */
const HOLDING_CALLBACKS = /* @__PURE__ */ new WeakSet<object>();

/**
 * The warnings {@link watchUndefinedAncestors} gives once an ancestor is defined, each given or awaited once. Filled in
 * development alone.
 */
const WATCHED_INJECTIONS = /* @__PURE__ */ new Set<string>();

/**
 * The callbacks an element holding its connection does not forward while its injectors are pending.
 */
const HELD_CALLBACKS = ['connectedCallback', 'disconnectedCallback'] as const;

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
 * The providers of the root of every document (see {@link provideRoot}), in the order they are given; `null` until
 * they are given.
 */
let rootProviders: readonly GivenProvider[] | null = null;

/**
 * The values the root of each document created, by token: a server rendering a page in a document of its own, the
 * pages it renders at the same time share none.
 */
let rootValues = new WeakMap<InjectionNode, Map<Token<unknown>, unknown>>();

/**
 * The elements of a multiple token of the root created before one of them threw, kept in the values of the root in
 * place of the array: as a node keeps each element in its slot, the next injection creates only the ones left, and
 * `disposeProviders` disposes of the ones created.
 */
class PartialElements {
  /**
   * @param elements - The elements, the ones created first.
   * @param created - How many are created.
   */
  constructor(public readonly elements: unknown[], public created: number) {}
}

/**
 * The documents whose root started (see {@link startRoot}), with whether their initializers are over (see `Started`).
 */
let rootStarts = new WeakMap<InjectionNode, Started>();

/**
 * The objects and the functions {@link disposeProviders} forgot after creating them: the values of the classes and the
 * factories, and the arrays of the multiple tokens, of the nodes and of the roots. `@Inject` looks them up again (see
 * {@link isForgotten}). `null` until a provider disposes of one.
 *
 * N.B. Deliberate, to save memory: one weak entry per value forgotten, never one per element injecting it, which keeps
 * nothing but the value in the storage of its accessor. Do not keep the elements injecting a value.
 */
let forgottenValues: WeakSet<object> | null = null;

/**
 * Reads the injectors out of the DOM given to a node (see {@link findLinked}): `null` until {@link provideOn} gives one,
 * so that the lookups of an application giving none read no property more per level.
 */
let linkedLookup: ((node: InjectionNode, token: Token<unknown>, merge: boolean | undefined) => unknown) | null = null;

/**
 * Whether an element of the page may hold the node the lookups go on from (see {@link OWNER}), read on `globalThis` as
 * each walk up the tree starts (see {@link checkOwners}) until it is.
 *
 * N.B. Deliberate, for the time of a lookup: most applications open no portal and no dialog, and reading the key, or the
 * name, of every node a lookup passes by takes it from a quarter to twice longer in the three engines. Do not read it on
 * the nodes before it is `true`.
 */
let ownersGiven = false;

/**
 * Starts the root of a document (see {@link startRoot}): `null` until {@link provideRootInitializer} is called, by
 * {@link provideInitializer} or alone.
 *
 * N.B. Deliberate, as {@link startingOnConnection}: set by the functions creating the initializers, so that the bundle of
 * an application giving none holds nothing of what starts them, which a bundler cannot tell from the lists of providers.
 * Do not call `startRoot` nor `startOnConnection` from {@link provideRoot} nor {@link defineClassProviders}.
 */
let startingRoot: typeof startRoot | null = null;

/**
 * Makes the elements of a class start their injector as they are connected: `null` until an initializer of a class is
 * created, {@link startOnConnection} once {@link provideInitializer} is called, {@link holdConnection}, which does more,
 * once {@link waitForInitializers} is.
 */
let startingOnConnection: typeof holdConnection | null = null;

/**
 * The class of the injectors out of the DOM created with each list of providers (see {@link injectorClassOf}), `null`
 * until the first one is created.
 */
let injectorClasses: WeakMap<readonly unknown[], new (parent: InjectionNode) => OutOfDomInjector> | null = null;

/**
 * Reads and writes whether the injector of a node started, in the node itself (see {@link INITIALIZED}).
 */
const NODE_STARTS: Starts = {
  get: node => node[INITIALIZED],
  set: (node, started) => {
    node[INITIALIZED] = started;
  },
  above: aboveOf
};

/**
 * Reads and writes whether the root of a document started, among the ones of the module (see {@link rootStarts}), read
 * at each call: once the root is reset, the initializers still pending are not called. Nothing is above a root.
 *
 * N.B. Deliberate: a root never ends while it waits for an injector above, having none, so it is never set to
 * `undefined`. What the nodes alone need stays out of it: the bundle of an application whose only initializer is the one
 * of its router holds nothing of {@link aboveOf}.
 */
const ROOT_STARTS: Starts = {
  get: root => rootStarts.get(root),
  set: (root, started) => {
    rootStarts.set(root, started as Started);
  }
};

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
const mergedLevels = /* @__PURE__ */ new Array<unknown>();

/**
 * The tokens whose values are being created, the outermost first, which name a circular dependency.
 */
const creating = /* @__PURE__ */ new Array<Token<unknown>>();

/**
 * Injects the value of a token while a provider creates a value: in a factory, or in the constructor or a field
 * initializer of a class a provider creates. The value is looked up from the node providing the one being created, its
 * own providers included.
 *
 * @template Value - The type of the value.
 * @param token - The token.
 * @param options - `merge: true`, and how the value is looked up.
 * @returns The values of every level in one array, empty when no provider gives the token.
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
 * @param options - How the value is looked up.
 * @returns The value.
 * @throws When no provider is creating a value, or no provider gives the token.
 */
export function inject<Value>(token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): Value;
/**
 * Injects the value of a token while a provider creates a value: in a factory, or in the constructor or a field
 * initializer of a class a provider creates. The value is looked up from the node providing the one being created, its
 * own providers included.
 *
 * @template Value - The type of the value.
 * @param token - The token.
 * @param options - `optional: true`, or a condition.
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
export function inject<Value>(token: Token<Value>, options?: OptionalInjectOptions): Value | undefined;
/**
 * Injects the value of a token into a node, looking it up from the node: its own providers, then the ones of its
 * ancestors, through the shadow roots up to their hosts, then the root of its document. An element that cannot use
 * `@Inject` calls it once connected, and so does one whose providers are declared by an ancestor defined after it, once
 * the ancestor is defined. A node given an injector out of the DOM (see {@link provideOn}) reads it after its own
 * providers. Given an injector out of the DOM (see {@link createInjector}), the value is looked up from the injector:
 * its providers, then the ones of its parents.
 *
 * @template Value - The type of the value.
 * @param node - The node, connected, or an injector out of the DOM, whose parents lead to a node connected.
 * @param token - The token.
 * @param options - `merge: true`, and how the value is looked up.
 * @returns The values of every level in one array, empty when no provider gives the token.
 * @throws When the node is not connected.
 *
 * @example
 * ```ts
 * customElements.whenDefined('shop-page').then(() => this.cart = inject(this, CartService));
 * ```
 */
export function inject<Value extends readonly unknown[]>(node: Node | Injector, token: Token<Value>, options: MergeInjectOptions): Value;
/**
 * Injects the value of a token into a node, looking it up from the node: its own providers, then the ones of its
 * ancestors, through the shadow roots up to their hosts, then the root of its document. An element that cannot use
 * `@Inject` calls it once connected, and so does one whose providers are declared by an ancestor defined after it, once
 * the ancestor is defined. A node given an injector out of the DOM (see {@link provideOn}) reads it after its own
 * providers. Given an injector out of the DOM (see {@link createInjector}), the value is looked up from the injector:
 * its providers, then the ones of its parents.
 *
 * @template Value - The type of the value.
 * @param node - The node, connected, or an injector out of the DOM, whose parents lead to a node connected.
 * @param token - The token.
 * @param options - How the value is looked up.
 * @returns The value.
 * @throws When the node is not connected, or no provider gives the token.
 */
export function inject<Value>(node: Node | Injector, token: Token<Value>, options?: InjectOptions & { readonly merge?: false; readonly optional?: false }): Value;
/**
 * Injects the value of a token into a node, looking it up from the node: its own providers, then the ones of its
 * ancestors, through the shadow roots up to their hosts, then the root of its document. An element that cannot use
 * `@Inject` calls it once connected, and so does one whose providers are declared by an ancestor defined after it, once
 * the ancestor is defined. A node given an injector out of the DOM (see {@link provideOn}) reads it after its own
 * providers. Given an injector out of the DOM (see {@link createInjector}), the value is looked up from the injector:
 * its providers, then the ones of its parents.
 *
 * @template Value - The type of the value.
 * @param node - The node, connected, or an injector out of the DOM, whose parents lead to a node connected.
 * @param token - The token.
 * @param options - `optional: true`, or a condition, and how the value is looked up.
 * @returns The value, `undefined` when no provider gives the token.
 * @throws When the node is not connected.
 *
 * @example
 * ```ts
 * customElements.whenDefined('shop-page').then(() => this.cart = inject(this, CartService));
 * ```
 */
export function inject<Value>(node: Node | Injector, token: Token<Value>, options?: OptionalInjectOptions): Value | undefined;
export function inject(first: Node | Injector | Token<unknown>, second?: Token<unknown> | InjectOptions, third?: InjectOptions): unknown {
  if (typeof first !== 'function' && !(first instanceof DIToken)) {
    return injectInto(first as InjectionNode, second as Token<unknown>, toFlags(third));
  }

  if (!creator) {
    throw new Error(!DEV_MODE ? `inject(${nameOf(first)}): no provider creating` : `inject(${nameOf(first)}) is called while no provider creates a value: call it in a factory, or in the constructor or a field initializer of a class a provider creates; an element injects with @Inject, or with inject(element, token) once connected${otherCopy()}`);
  }

  return lookup(creator, first, toFlags(second as InjectOptions | undefined));
}

/**
 * Gives providers to the root of every document, which gives their values when no node does: the providers given last
 * win for the same token. Called once, as an application starts, before its components are defined. A test calls
 * {@link resetRoot} once over, which lets it be called again. The server rendering of the development server evaluates
 * the entry of the server again when one of its modules changes: called again there (see {@link DEV_SERVER}), it
 * replaces the providers of the root, as {@link resetRoot} then a first call would.
 *
 * Then the root of the document of the browser starts: its initializers are called at once (see
 * {@link provideInitializer}). The root of any other document starts before the first of its elements holding
 * initializers, and on the server before each page is rendered.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param providers - The providers, and the initializers of the root (see {@link provideInitializer}).
 * @returns A promise settled once the initializers of the root of the document are over, the asynchronous ones
 *   included, rejected with what one throws or rejects with: await it before defining the components relying on them.
 *   Fulfilled at once without a document, on the server.
 * @throws An `Error` when the root already has its providers, out of the development server, and a `TypeError` when the
 *   root of the document already has a value of one of their tokens, which the factory of a `DIToken` or
 *   `@ProvideIn('root')` created before, or, in development, when nothing starts an initializer given: the providers are
 *   not given.
 *
 * @example
 * ```ts
 * await provideRoot([
 *   { token: API_URL, value: 'https://api.example.com' },
 *   ConfigService,
 *   provideRootInitializer(() => inject(ConfigService).load())
 * ]);
 * await import('./app/app.component');
 * ```
 */
export function provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values, 'root'>): Promise<void> {
  if (SERVER && rootProviders && (globalThis as Record<symbol, unknown>)[DEV_SERVER]) {
    resetRoot();
  } else if (rootProviders) {
    throw new Error(!DEV_MODE ? 'provideRoot(): called twice' : 'provideRoot() is called once, as the application starts: the root already has its providers (a test calls resetRoot() once over)');
  }

  const merged = mergeProviders(null, providers);
  if (DEV_MODE && INITIALIZERS.has(merged)) {
    checkStarting('provideRoot()', startingRoot);
  }

  assertNoRootValue(merged);
  rootProviders = merged;
  try {
    return Promise.resolve(typeof document === 'undefined' ? undefined : startingRoot?.(document));
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Checks that the root of the document of the browser has no value of a token of the providers given to it, created
 * before them by the factory of a `DIToken` or by `@ProvideIn('root')`: the document would keep that value for good, the
 * other documents creating the one of the provider, which would judge it when disposing of it.
 *
 * N.B. The roots of the other documents are not read: a `WeakMap` keeps them, listing none. Only the browser creates a
 * value before the application gives its providers, and only in its document.
 *
 * @param providers - The providers given to the root, merged.
 * @throws A `TypeError` naming the first token holding a value.
 */
function assertNoRootValue(providers: readonly GivenProvider[]): void {
  const values = typeof document === 'undefined' ? undefined : rootValues.get(document);
  if (!values) {
    return;
  }

  for (let i = 0; i < providers.length; i++) {
    const token = tokenOf(providers[i]);
    if (values.has(token)) {
      throw new TypeError(!DEV_MODE ? `${nameOf(token)}: root value already created` : `${nameOf(token)} has a value at the root of the document already, created before provideRoot() gave its provider: call provideRoot() before anything injects it, as the application starts`);
    }
  }
}

/**
 * Creates an initializer, given among the providers of a class (see `@Provide`) or of the root (see
 * {@link provideRoot}): a callback setting up what the providers create, which can call {@link inject} as a factory
 * does. It is not a provider: it has no token and gives no value. One given to the root alone is created by
 * {@link provideRootInitializer}, which brings less code into the application.
 *
 * The initializers are called as their injector starts, whether a value is injected or not: the ones of an element as
 * it is connected, before its `connectedCallback`, and on the server as it enters the tree of its page; the ones of the
 * root as {@link provideRoot} is called, for the document of the browser, and before the elements of any other
 * document, each page of the server included. They are called in the order of the list, the ones of the parent classes
 * first, once: an element moved is not started again; one whose providers are disposed of (see
 * {@link disposeProviders}) is, at its next connection. An element removed while some wait for an asynchronous one, or
 * for an injector above, calls none of them out of its tree: it starts again, from the first, at its next connection.
 * One moved while it waits for an injector above waits for the ones above its new place.
 *
 * An asynchronous initializer, returning a promise, is awaited before the next one is called. An injector starts once
 * the ones above it are over, the root included: the initializers of an element connected while an ancestor, or the
 * root, still awaits one are called once they are all over; below a component the server rendered whose module is not
 * evaluated yet, once it is defined and its own are over. Only the initializers wait: the elements render as usual, and
 * a component needing a service set up reads a signal of the service telling it, or asks to connect once they are over
 * with {@link waitForInitializers}.
 *
 * What one throws, or rejects with, stops the ones after it, and the injectors below never start: a throw goes to what
 * started the injector (the `connectedCallback`, the rendering of the page), a rejection to the promise of
 * {@link provideRoot} for the root, and is reported as unhandled for an element (written with `console.error` on the
 * server, where an unhandled rejection would end Node). The application awaits the promise of
 * {@link provideRoot} before importing its components, and the server awaits the root of each page before rendering it.
 *
 * @param initializer - The callback. It receives the node providing it: the element declaring it, or the document at
 *   the root. {@link inject} works in its synchronous part, before its first `await`. A promise it returns is awaited,
 *   any other value ignored.
 * @returns The initializer.
 *
 * @example
 * ```ts
 * \@Provide([CartService, provideInitializer(() => inject(CartService).restore())])
 * class ShopPage extends HTMLElement {}
 * ```
 */
export function provideInitializer(initializer: (owner: Node) => unknown): InitializerProvider {
  startingOnConnection ??= startOnConnection;
  return provideRootInitializer(initializer) as InitializerProvider;
}

/**
 * Creates an initializer of the root, called as the ones of {@link provideInitializer} are, which {@link provideRoot}
 * accepts and `@Provide` refuses: an application whose only initializers are of the root leaves out of its bundle the
 * code starting the injectors of the elements. It is what a library giving providers to the root uses.
 *
 * @param initializer - The callback. It receives the document. {@link inject} works in its synchronous part, before its
 *   first `await`. A promise it returns is awaited, any other value ignored.
 * @returns The initializer.
 *
 * @example
 * ```ts
 * await provideRoot([
 *   RouterService,
 *   I18nService,
 *   provideRootInitializer(() => inject(RouterService).listen()),
 *   provideRootInitializer(async () => {
 *     const i18n = inject(I18nService);
 *     await i18n.load(navigator.language);
 *   })
 * ]);
 * ```
 */
export function provideRootInitializer(initializer: (owner: Node) => unknown): InitializerProvider<'root'> {
  startingRoot = startRoot;
  installStart();
  return { initializer } as GivenInitializer as InitializerProvider<'root'>;
}

/**
 * Asks, among the providers of a class (see `@Provide`), that its elements connect once their injectors are over: their
 * initializers (see {@link provideInitializer}), wherever it is in the list, and the ones of the injectors above them,
 * the root included. The `connectedCallback` of an element runs then, and for a Xaendar component its `onInit` and its
 * render; on the server the component is rendered then. An element never connects when one failed; removed meanwhile, it
 * is neither connected nor disconnected, and what its providers created is disposed of (see {@link disposeProviders}):
 * inserted again, it starts again. The elements of its subclasses wait too: a subclass declaring its own connection
 * callbacks passes through `@Provide` as well, `@Provide([])` at least.
 *
 * @returns What the list of the class holds.
 *
 * @example
 * ```ts
 * \@Provide([SettingsService, provideInitializer(() => inject(SettingsService).load()), waitForInitializers()])
 * class SettingsPage extends HTMLElement {}
 * ```
 */
export function waitForInitializers(): InitializerProvider<'class'> {
  startingOnConnection = holdConnection;
  installStart();
  return WAITING as InitializerProvider<'class'>;
}

/**
 * Installs what starts the injectors of a DOM calling no `connectedCallback` (see {@link CONNECTED}), called by what
 * creates an initializer. Only where {@link SERVER} says the server may run this code.
 */
function installStart(): void {
  if (DEV_MODE) {
    markCopy();
  }

  if (SERVER) {
    installHook(CONNECTED, connected);
  }
}

/**
 * Records, in development, that this copy of the package gives providers on the page, so that another one can tell why it
 * does not find them (see {@link otherCopy}). Called by what declares something, never when the module is evaluated. Not
 * on the dev server, where each evaluation of this module would be taken for a copy.
 */
function markCopy(): void {
  const holder = globalThis as Record<symbol, Set<unknown> | undefined>;
  if (!holder[DEV_SERVER]) {
    (holder[COPIES] ??= new Set()).add(inject);
  }
}

/**
 * Tells, at the end of an error of development, that another copy of the package gives providers on the page, which this
 * one cannot see: the error would otherwise blame the code of the application.
 *
 * @returns The sentence, empty when there is no other copy.
 */
function otherCopy(): string {
  const copies = [...(globalThis as Record<symbol, Set<unknown> | undefined>)[COPIES] ?? []];
  return copies.some(copy => copy !== inject) ? '. Two copies of @xaendar/di run on this page, and neither sees the providers of the other: an application holds one, with the packages of Xaendar at the same version (npm ls @xaendar/di shows them)' : '';
}

/**
 * Installs on `globalThis` a function the DOM of the server calls. The first evaluation of this module keeps its own, but
 * on the dev server (see {@link DEV_SERVER}), where the last one takes its place: Vite restarting evaluates this module
 * again in the same process, and the functions of the evaluation before start a root no application uses any longer.
 *
 * @param key - The key of the function.
 * @param hook - The function.
 */
function installHook(key: symbol, hook: unknown): void {
  const hooks = globalThis as Record<symbol, unknown>;
  if (hooks[DEV_SERVER]) {
    hooks[key] = hook;
  } else {
    hooks[key] ??= hook;
  }
}

/**
 * The providers the tests give to their fixtures (`providers` of `createFixture` of `@xaendar/core/testing`), by the
 * element of the component, `undefined` in a build for production. The map is on `globalThis`, under a key shared
 * through the registry of the symbols: core writes it without depending on this package, and every copy of this one
 * reads it. It is created as the module is evaluated, in development alone, so that core tells a test whose application
 * does not load the package, where the providers would do nothing.
 *
 * N.B. Deliberate: the map alone is created then, never a function of the injector, which a bundle importing a token alone
 * would keep. Empty, it costs a lookup the read of its size.
 */
const FIXTURE_PROVIDERS: Map<InjectionNode, FixtureProviders> | undefined = DEV_MODE ? (globalThis as Record<symbol, Map<InjectionNode, FixtureProviders> | undefined>)[Symbol.for('xaendar.fixtureProviders')] ??= new Map() : undefined;

/**
 * The key of the member by which a token the root creates by itself names the token it reads its options from: in a
 * fixture giving those options, it has a value of its own, made from them (see {@link findInFixture}). `@xaendar/http`
 * writes it on the `HttpClient`, whose options `provideHttp` gives, in development alone.
 */
const FIXTURE_SOURCE = /* @__PURE__ */ Symbol.for('xaendar.fixtureSource');

/**
 * The key, on `globalThis`, of how many times {@link resetRoot} was called. `@xaendar/http`, which leaves the injector out
 * of the bundle of an application needing it for nothing else, reads there whether what it recalls of the root still
 * holds.
 */
const ROOT_RESETS = /* @__PURE__ */ Symbol.for('xaendar.rootResets');

/**
 * Removes the providers and the initializers given to the root (see {@link provideRoot}), which can then be given
 * again, and forgets the values the roots of the documents created, without disposing of them (see
 * {@link disposeProviders}), and which of them started: what a test calls once it is over. The initializers of the root
 * still pending are not called.
 */
export function resetRoot(): void {
  rootProviders = null;
  rootValues = new WeakMap();
  rootStarts = new WeakMap();
  const counts = globalThis as { [ROOT_RESETS]?: number };
  counts[ROOT_RESETS] = (counts[ROOT_RESETS] ?? 0) + 1;
}

/**
 * Disposes of the values the providers of a node created, calling their `[Symbol.dispose]()`, and forgets them: the
 * next injection creates them again, and an accessor `@Inject` holding one looks it up again at its next read while its
 * element is connected (see {@link isForgotten}). For a document, the values its root created too. It ends the
 * injector: its initializers still pending are not called, and the node starts again at its next connection, calling
 * them again (see {@link provideInitializer}). The values a provider received (`value`) or took from another token
 * (`existing`) are not disposed of.
 *
 * The values of a node are disposed of from the last provider of its list to the first, whatever the order they were
 * created in: list a provider after the ones its value injects, so that it is disposed of before them. The values of
 * the root are disposed of in the order their creation started: a value before the ones it injected while being
 * created.
 *
 * A Xaendar component calls it in its `onDestroy`; any other element when it knows it will not be used again, since
 * an element disconnected may be moved and connected again. An element removed while it waits for its initializers (see
 * {@link waitForInitializers}), whose class is told nothing, calls it by itself. The injector out of the DOM given to a
 * node (see {@link provideOn}) is not the node's: disposing of the node leaves it as it is. Given an injector out of the
 * DOM, it disposes of its values only, the nodes it is given to keeping it: `[Symbol.dispose]()` of the injector unlinks
 * them too.
 *
 * @param node - The node, or an injector out of the DOM (see {@link createInjector}).
 * @throws What a `[Symbol.dispose]()` throws, once every value is disposed of: an `AggregateError` when several throw.
 */
export function disposeProviders(node: Node | Injector): void {
  let errors: unknown[] | undefined;
  const target = node as InjectionNode;
  if (target[INITIALIZED] !== undefined) {
    target[INITIALIZED] = undefined;
  }

  rootStarts.delete(target);
  const state = target[STATE];
  if (state !== undefined) {
    // A node holding values holds providers
    const providers = providersOf(target) as readonly GivenProvider[];
    if (holdsOne(providers)) {
      target[STATE] = undefined;
      if (createsValue(providers[0])) {
        forget(state);
        errors = disposeValue(state, errors);
      }
    } else {
      const values = state as unknown[];
      for (let i = values.length - 1; i >= 0; i--) {
        const value = values[i];
        values[i] = NOT_CREATED;
        // The arrays of the multiple tokens follow the values, forgotten: their elements are disposed of in their own slots
        if (i >= providers.length) {
          forget(value);
        } else if (createsValue(providers[i])) {
          forget(value);
          errors = disposeValue(value, errors);
        }
      }
    }
  }

  const values = rootValues.get(target);
  if (values) {
    rootValues.delete(target);
    for (const [token, value] of values) {
      errors = disposeRootValue(token, value, errors);
    }
  }

  if (errors) {
    throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Disposing of the values of the providers failed');
  }
}

/**
 * Creates an injector out of the DOM: it gives the values of its providers, created the first time their token is
 * injected, and looks up the others from its parent, an injector or a node (its providers, then the ones above it, up to
 * the root of its document). Given to a node with {@link provideOn}, it gives them to the node and to the nodes below
 * it, as the providers of a class would: what a function creating elements, a dialog, an overlay, a router, gives them.
 *
 * Its values are created with the injector as their node: a factory receives the injector as its `owner`, and what they
 * inject is looked up from the injector, never from the node it is given to. `[Symbol.dispose]()` disposes of them (see
 * {@link disposeProviders}) and unlinks the injector from the nodes it is given to; injected again, they are created
 * again. An injector descending from a node not connected cannot be injected from, as that node cannot, neither with
 * `inject(injector, token)` nor through a node it is given to.
 *
 * The same list of providers gives the same class of injectors: a list written at each call creates a class at each
 * call, collected with its injectors, which is fine where the calls are few (a test, a dialog opened by a click). Where
 * they are many, keep the list in a constant of a module, and give what changes at each call to a value of the injector
 * once it is created (a store set after it is injected) rather than as a provider of its own.
 *
 * @template Values - The types of the values, in the order of the providers.
 * @param providers - The providers, without initializers: a constant of a module where the calls are many.
 * @param parent - The injector or the node the lookups go on from: `document` for the root.
 * @returns The injector.
 * @throws A `TypeError` when the providers hold an initializer (see {@link provideInitializer}): an injector out of the
 *   DOM is never connected, so it would never start it.
 *
 * @example
 * ```ts
 * const DIALOG_PROVIDERS = [DialogStore] as const;
 *
 * const injector = createInjector(DIALOG_PROVIDERS, document);
 * inject(injector, DialogStore).title.set(title);
 * provideOn(dialog, injector);
 * document.body.append(dialog);
 * // once closed
 * dialog.remove();
 * injector[Symbol.dispose]();
 * ```
 */
export function createInjector<const Values extends readonly unknown[]>(providers: InjectorProvidersOf<Values>, parent: Node | Injector): Injector {
  const Class = injectorClassOf(providers as readonly (GivenProvider | GivenInitializer)[]);
  return new Class(parent as InjectionNode) as unknown as Injector;
}

/**
 * Gives an injector out of the DOM (see {@link createInjector}) to a node, before it is connected: the lookups reaching
 * the node read, after the providers of its class, the ones of the injector, then the ones of its parents that are
 * injectors, then go on above the node. The chain stops at a node, the one the injector descends from being never read
 * from below, and at the first injector a node above reads in its turn, the one given to an ancestor of the node or a
 * parent of it: read there, at the outer level, it is read once per lookup, and a class providing a token between the
 * two nodes wins over it. An injector given to a node that is no ancestor, a sibling or a node removed, is read as any
 * other. `self` reads the class of the node and these injectors, `skipSelf` from the node passes over them all, `merge`
 * merges each of them once.
 *
 * A node holds one injector: given another, it leaves the previous one, `null` leaving it. An injector may be given to
 * several nodes, and a node removed or collected while holding it leaves nothing behind. Disposing of the injector
 * unlinks it from all of them; disposing of the node (see {@link disposeProviders}) leaves the injector as it is. An
 * injector descending from a node not connected throws as the lookups reach it, as that node would (see
 * {@link inject}).
 *
 * @param node - The node: an element, or a shadow root.
 * @param injector - The injector, `null` to leave the one the node holds.
 *
 * @example
 * ```ts
 * provideOn(dialog, createInjector(DIALOG_PROVIDERS, document));
 * ```
 */
export function provideOn(node: Node, injector: Injector | null): void {
  const target: InjectionNode = node;
  const link = injector ? (injector as unknown as InjectionNode)[LINK] ??= { injector: injector as unknown as InjectionNode } : undefined;
  if (target[LINKED] === link) {
    return;
  }

  target[LINKED] = link;
  if (link) {
    linkedLookup = findLinked;
  }
}

/**
 * An injector out of the DOM (see {@link createInjector}), a node of the lookups: its parent is its `parentNode`, and
 * the class created for its list of providers (see {@link injectorClassOf}) declares them, so that the lookups read it
 * as an element. It holds its parent, its values once one is created (see {@link STATE}), and the link it shares with
 * the nodes it is given to once given to one (see {@link LINK}).
 */
class OutOfDomInjector {
  declare [STATE]?: unknown;
  declare [LINK]?: InjectorLink;

  /**
   * @param parentNode - The injector or the node the lookups go on from.
   */
  constructor(public readonly parentNode: InjectionNode) {}

  /**
   * No type of node: neither a document nor a shadow root, whose parent is not the `parentNode`.
   */
  get nodeType(): number {
    return 0;
  }

  /**
   * The document of its parent: what a factory reads from the injector it receives as its `owner`.
   */
  get ownerDocument(): InjectionNode | null {
    const { parentNode } = this;
    return isDocument(parentNode) ? parentNode : parentNode.ownerDocument ?? null;
  }

  /**
   * Whether its parent is connected, a node not connected keeping it from being injected from as it keeps the node (see
   * {@link injectInto}), directly or through a node it is given to (see {@link findLinked}): a value of the root would
   * be kept for the wrong document.
   */
  get isConnected(): boolean {
    return !isDetached(this.parentNode);
  }

  /**
   * Unlinks the injector from the nodes it is given to (see {@link provideOn}), then disposes of its values (see
   * {@link disposeProviders}).
   *
   * @throws What a `[Symbol.dispose]()` of a value throws, once every value is disposed of.
   */
  [Symbol.dispose](): void {
    const link = this[LINK];
    if (link) {
      link.injector = null;
      this[LINK] = undefined;
    }

    disposeProviders(this as unknown as Injector);
  }
}

/**
 * Gives the class of the injectors out of the DOM created with a list of providers, creating it the first time: the
 * class declares the providers (see {@link CLASS_PROVIDERS}), as a class of elements does, so that the lookups read an
 * injector as any node.
 *
 * N.B. Deliberate, to save memory: one class per list, shared by every injector created with it, which holds no list of
 * its own. Do not keep the providers in the injector.
 *
 * @param providers - The providers.
 * @returns The class.
 * @throws A `TypeError` when the providers hold an initializer.
 */
function injectorClassOf(providers: readonly (GivenProvider | GivenInitializer)[]): new (parent: InjectionNode) => OutOfDomInjector {
  injectorClasses ??= new WeakMap();
  let Class = injectorClasses.get(providers);
  if (!Class) {
    // What protects the state: an initializer ignored would leave what it sets up undone
    if (providers.some(isInitializer)) {
      throw new TypeError(!DEV_MODE ? 'createInjector(): initializers refused' : 'createInjector() is given an initializer, which an injector out of the DOM never starts, never being connected: give it to the providers of a class (@Provide) or of the root (provideRoot())');
    }

    Class = class extends OutOfDomInjector {};
    CLASS_PROVIDERS.set(Class, mergeProviders(null, providers));
    injectorClasses.set(providers, Class);
  }

  return Class;
}

/**
 * Gives the value of a token among the injectors out of the DOM a node reads (see {@link provideOn}): the one it is
 * given, then its parents that are injectors, up to the first one the lookup reads above the node (see
 * {@link endOfChain}), and never their node. A node given an injector disposed of since is unlinked.
 *
 * @param node - The node, given an injector.
 * @param token - The token.
 * @param merge - Whether the value of each injector is pushed among the levels of the merge running (see
 *   {@link lookupMerged}).
 * @returns The value, {@link NOT_FOUND} when no injector has a provider of the token, and always for a merge.
 * @throws When the injector descends from a node not connected, as {@link injectInto} throws for the node itself: its
 *   values would look up from a tree it is not in. When its value depends on itself, and what creating it throws.
 */
function findLinked(node: InjectionNode, token: Token<unknown>, merge: boolean | undefined): unknown {
  let current = node[LINKED]!.injector;
  if (!current) {
    node[LINKED] = undefined;
    return NOT_FOUND;
  }

  // Every injector of the chain descends from the same node or document: checking the first one checks them all
  if (isDetached(current)) {
    throw notConnected(`the injector given to ${describe(node)}`, token);
  }

  const end = endOfChain(node, current);
  while (current !== null && current !== end) {
    const value = findIn(current, token, merge);
    if (value !== NOT_FOUND && !merge) {
      return value;
    }

    const parent: InjectionNode | null = current.parentNode;
    current = parent instanceof OutOfDomInjector ? parent : null;
  }

  return NOT_FOUND;
}

/**
 * Finds where the chain of the injectors out of the DOM a node reads stops (see {@link findLinked}): at the first one
 * the chain of an ancestor of the node also reaches, the injector given to the ancestor or one of its parents, which
 * the lookup reads there, at the outer level. Decided by the nodes the lookup walks through (see {@link parentOf}), so
 * that an injector given to a node elsewhere, a sibling or a node removed, is read as any other, and each injector is
 * read once per lookup: a class between the two nodes wins over it, and a merge holds its value once.
 *
 * N.B. Deliberate, to save memory: the ancestors are walked again at each lookup reaching a node given an injector,
 * rather than the injectors keeping the nodes they are given to, or the nodes how far their chain goes. It costs the
 * lookups of the nodes given one only. Do not record the nodes in the injectors.
 *
 * @param node - The node, given an injector.
 * @param first - The injector given to the node.
 * @returns The first injector of the chain not to read, `null` when the chain is read up to a node or a document.
 */
function endOfChain(node: InjectionNode, first: InjectionNode): InjectionNode | null {
  let end: InjectionNode | null = null;
  for (let ancestor = parentOf(node); ancestor !== null && end !== first; ancestor = parentOf(ancestor)) {
    let reached = ancestor[LINKED]?.injector;
    while (reached instanceof OutOfDomInjector) {
      if (inChain(first, end, reached)) {
        // The parents of the injector reached are above it in the chain too
        end = reached;
        break;
      }

      reached = reached.parentNode;
    }
  }

  return end;
}

/**
 * Tells whether an injector out of the DOM is one of a chain read before it stops.
 *
 * @param first - The first injector of the chain.
 * @param end - The first injector not to read, `null` for the whole chain.
 * @param injector - The injector.
 * @returns Whether the chain reads it.
 */
function inChain(first: InjectionNode, end: InjectionNode | null, injector: InjectionNode): boolean {
  for (let current: InjectionNode = first; current !== end && current instanceof OutOfDomInjector; current = current.parentNode) {
    if (current === injector) {
      return true;
    }
  }

  return false;
}

/**
 * Gives the DOM of the server, which destroys no component, the function disposing of the providers of each page.
 * Called by what creates a value to dispose of (the providers of a class, the values of a root), never when the module
 * is evaluated: an application importing a token alone would keep the whole injector for it. Only where {@link SERVER}
 * keeps the call: the bundle of the browser holds {@link disposeProviders} for the code importing it alone.
 */
function installDisposal(): void {
  installHook(DISPOSED, disposeProviders);
}

/**
 * Tells whether a value is one {@link disposeProviders} forgot after creating it, and has not created again since: an
 * accessor `@Inject` holding it looks it up again.
 *
 * @param value - The value.
 * @returns `true` when it is forgotten; `false` for a primitive, and before any provider disposes of a value.
 */
export function isForgotten(value: unknown): boolean {
  return forgottenValues !== null && forgottenValues.has(value as object);
}

/**
 * Tells whether an array merged from every level of a token (`merge`, see {@link MERGE}) holds a value
 * {@link disposeProviders} forgot (see {@link isForgotten}): an accessor `@Inject` holding it merges the levels again,
 * the array being made anew by each lookup, never forgotten itself.
 *
 * @param values - The values merged.
 * @returns `true` when one of them is forgotten; `false` before any provider disposes of a value.
 */
export function holdsForgotten(values: readonly unknown[]): boolean {
  if (forgottenValues !== null) {
    for (const value of values) {
      if (forgottenValues.has(value as object)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Declares the providers and the initializers of the elements of a class (see `@Provide`), after the ones of its parent
 * classes. A class holding initializers, its parent classes' included, starts the injector of its elements as they are
 * connected (see {@link startingOnConnection}).
 *
 * @param target - The class.
 * @param providers - The providers and the initializers.
 * @throws A `TypeError` for a class whose providers are already known, given by a `@Provide` before or read by a
 *   lookup passing by an element of it or of a subclass (the lookups keep them for the class and its subclasses), and
 *   for a class holding initializers already defined as a custom element.
 */
export function defineClassProviders(target: CustomElementConstructor, providers: readonly (GivenProvider | GivenInitializer)[]): void {
  if (CLASS_PROVIDERS.has(target)) {
    throw new TypeError(!DEV_MODE ? `${target.name}: providers already given` : `${target.name} already has its providers: @Provide gives them once, in one list, before any element of the class or of its subclasses is looked up`);
  }

  const merged = mergeProviders(classProvidersOf(Object.getPrototypeOf(target)), providers);
  const initializers = INITIALIZERS.get(merged);
  if (initializers) {
    if (DEV_MODE) {
      checkStarting(target.name, startingOnConnection);
    }

    startingOnConnection?.(target, initializers);
  }

  CLASS_PROVIDERS.set(target, merged);
}

/**
 * Checks that something starts the initializers given to a class or to the root: one the types would refuse, written by
 * hand or created by another copy of this package, would never be called, and nothing would tell it.
 *
 * @param owner - What they are given to.
 * @param starting - What starts them, `null` when no function of this copy created one.
 * @throws A `TypeError` when nothing does.
 */
function checkStarting(owner: string, starting: object | null): void {
  if (!starting) {
    throw new TypeError(`${owner} is given an initializer nothing starts: create it with provideInitializer(), or with provideRootInitializer() for the root alone, of the same copy of @xaendar/di${otherCopy()}`);
  }
}

/**
 * Declares a class the root creates when no provider gives it (see `@ProvideIn`).
 *
 * @param target - The class.
 */
export function defineRootClass(target: object): void {
  if (DEV_MODE) {
    markCopy();
  }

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
  if (isDetached(node)) {
    throw notConnected(describe(node), token);
  }

  return lookup(node, token, flags);
}

/**
 * Creates the error of a node injecting a token before being connected, or of an injector out of the DOM read below a
 * node not connected (see {@link findLinked}).
 *
 * @param name - What injects, as the errors name it (see {@link describe}).
 * @param token - The token.
 * @returns The error.
 */
function notConnected(name: string, token: Token<unknown>): Error {
  return new Error(!DEV_MODE ? `${name} injects ${nameOf(token)}: not connected` : `${name} injects ${nameOf(token)} before being connected: the providers are found above it, once it is in its tree`);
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
  checkOwners();
  if (DEV_MODE && FIXTURE_PROVIDERS!.size > 0) {
    const replaced = findInFixture(node, token, flags);
    if (replaced !== NOT_FOUND) {
      return replaced;
    }
  }

  if (flags & MERGE) {
    return lookupMerged(node, token, flags);
  }

  // The root of a document is the level of the document: nothing is above it
  if (flags & (SELF | SKIP_SELF) && isDocument(node)) {
    const value = flags & SKIP_SELF ? NOT_FOUND : findInRoot(node, token);
    return value === NOT_FOUND ? notFound(node, token, flags) : value;
  }

  const start = flags & SKIP_SELF ? parentOf(node) : node;
  if (flags & SELF) {
    const value = start ? findIn(start, token) : NOT_FOUND;
    return value === NOT_FOUND ? notFound(node, token, flags) : value;
  }

  let top = node;
  let current = start;
  
  while (current) {
    const value = findIn(current, token);
    if (value !== NOT_FOUND) {
      if (DEV_MODE) {
        watchUndefinedAncestors(node, start, current, token);
      }

      return value;
    }

    top = current;
    current = parentOf(current);
  }

  const value = findInRoot(rootOf(top), token);
  if (DEV_MODE && (value !== NOT_FOUND || flags & OPTIONAL)) {
    watchUndefinedAncestors(node, start, null, token);
  }

  return value === NOT_FOUND ? notFound(node, token, flags) : value;
}

/**
 * Gives the value of a token among the providers a test gave to the fixture a node is in (see
 * {@link FIXTURE_PROVIDERS}), the closest fixture giving the token when one is inside another: the component of the
 * fixture and everything below it find it in place of any other provider of the token, nearer ones included.
 *
 * `skipSelf` from the component of the fixture starts above it, out of the fixture. `self` still tells whether the node
 * itself gives the token: the value is found where the node, or an injector given to it, has a provider of the token,
 * and at the component of the fixture. `merge` gives the value of the fixture alone, every level being replaced.
 *
 * A token the root creates from another one (see {@link FIXTURE_SOURCE}) is created again for a fixture giving that one.
 *
 * @param node - The node the value is injected into.
 * @param token - The token.
 * @param flags - How the value is looked up (see {@link toFlags}).
 * @returns The value, {@link NOT_FOUND} when no fixture gives the token to the node.
 * @throws When its value depends on itself, and what creating it throws. A `TypeError` when the providers of the fixture
 *   hold an initializer, which the types refuse.
 */
function findInFixture(node: InjectionNode, token: Token<unknown>, flags: number): unknown {
  const start = flags & SKIP_SELF ? parentOf(node) : node;
  const source = (token as { readonly [FIXTURE_SOURCE]?: Token<unknown> })[FIXTURE_SOURCE];
  for (let current = start; current !== null; current = parentOf(current)) {
    const given = fixtureInjectorOf(current);
    const injector = given && source && !givesToken(given, token) && givesToken(given, source) ? sourcedInjectorOf(current, token) : given;
    if (injector && givesToken(injector, token)) {
      if (flags & SELF && current !== start && !givesToken(start!, token)) {
        return NOT_FOUND;
      }

      const value = findIn(injector, token);
      // A merge gives an array of its own, as `lookupMerged` does
      return flags & MERGE ? Array.isArray(value) ? Array.from(value) : [value] : value;
    }
  }

  return NOT_FOUND;
}

/**
 * Gives the injector holding the values of the providers a test gave to the fixture of a component, creating it at the
 * first lookup: an injector out of the DOM whose parent is the component, never given to it (see {@link provideOn}),
 * since {@link findInFixture} reads it before any other provider.
 *
 * @param node - The node.
 * @returns The injector, `undefined` when the node is not the component of a fixture given providers.
 * @throws A `TypeError` when the providers hold an initializer.
 */
function fixtureInjectorOf(node: InjectionNode): InjectionNode | undefined {
  const fixture = FIXTURE_PROVIDERS!.get(node);
  if (!fixture) {
    return undefined;
  }

  let injector = fixture.injectors.get(inject);
  if (!injector) {
    injector = new (injectorClassOf(fixture.providers as readonly GivenProvider[]))(node);
    fixture.injectors.set(inject, injector);
  }

  return injector as unknown as InjectionNode;
}

/**
 * Gives the injector holding the value of a token the root creates by itself, created again for a fixture from the options
 * its providers hold (see {@link FIXTURE_SOURCE}): disposed of with the others of the fixture.
 *
 * @param node - The component of the fixture.
 * @param token - The token: a class of the root, or a token with a factory.
 * @returns The injector.
 */
function sourcedInjectorOf(node: InjectionNode, token: Token<unknown>): InjectionNode {
  const { injectors } = FIXTURE_PROVIDERS!.get(node)!;
  let injector = injectors.get(token);
  if (!injector) {
    injector = new (injectorClassOf([typeof token === 'function' ? token : { token, factory: (token as DIToken<unknown>).factory! }] as readonly GivenProvider[]))(node);
    injectors.set(token, injector);
  }

  return injector as unknown as InjectionNode;
}

/**
 * Tells whether a node has a provider of a token, or an injector out of the DOM given to it that the lookups read there
 * (see {@link findLinked}), without creating its value.
 *
 * @param node - The node.
 * @param token - The token.
 * @returns Whether one of them gives the token.
 */
function givesToken(node: InjectionNode, token: Token<unknown>): boolean {
  let current: InjectionNode | null = node;
  const first = node[LINKED]?.injector;
  const end = first ? endOfChain(node, first) : null;
  while (current) {
    const providers = providersOf(current);
    if (providers && indexOfToken(providers, token) !== -1) {
      return true;
    }

    const next: InjectionNode | null | undefined = current === node ? first : current.parentNode;
    current = next instanceof OutOfDomInjector && next !== end ? next : null;
  }

  return false;
}

/**
 * Gives the value of a token among the providers of a node, creating it the first time: the ones of its class, then,
 * for a node given an injector out of the DOM (see {@link provideOn}), the ones of the injector and of its parents the
 * nodes above do not read (see {@link findLinked}).
 *
 * @param node - The node.
 * @param token - The token.
 * @param merge - Whether the value of each of these providers is pushed among the levels of the merge running (see
 *   {@link lookupMerged}), instead of the first one found being given.
 * @returns The value, {@link NOT_FOUND} when the node has no provider of the token; anything for a merge.
 * @throws When its value depends on itself, and what creating it throws.
 */
function findIn(node: InjectionNode, token: Token<unknown>, merge?: boolean): unknown {
  const providers = providersOf(node);
  const index = providers ? indexOfToken(providers, token) : -1;
  const value = index === -1 ? NOT_FOUND : isMultiple(providers![index], token) ? collectIn(node, providers!, token) : valueIn(node, providers!, index, token);
  if (merge && value !== NOT_FOUND) {
    mergedLevels.push(value);
  }

  // `linkedLookup` first: an application giving no injector to a node reads no property of the node here
  return (merge || value === NOT_FOUND) && linkedLookup !== null && node[LINKED] !== undefined ? linkedLookup(node, token, merge) : value;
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
    // the value of an alias is the one of its token, kept there: kept here too, it would outlive its disposal
    writeValue(node, state, index, isAlias(providers[index]) ? NOT_CREATED : created === undefined ? UNDEFINED : created);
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
 * Makes the elements of a class start their injector as they are connected (see {@link startInjector}), before the
 * `connectedCallback` of the class.
 *
 * @param target - The class.
 * @throws A `TypeError` when the class is already defined in the global registry.
 */
function startOnConnection(target: CustomElementConstructor): void {
  wrapCallback(target, 'connectedCallback', (element, forward) => {
    startInjector(element);
    forward(element);
  });
}

/**
 * Makes the elements of a class start their injector as they are connected: as {@link startOnConnection} does, unless
 * the class, itself or through a parent class, waits for its injectors (see {@link waitForInitializers}).
 *
 * An element of a class waiting calls the `connectedCallback` of its class once they are over (see {@link readiness}),
 * never when they failed, and only while it stays connected: its `disconnectedCallback` does not call the one of its
 * class while the connection is held (see {@link DEFERRED}), so that a component never connected is not destroyed. No
 * callback of the class runs then, so what its providers created is disposed of here, unless the element is only moved.
 *
 * @param target - The class.
 * @param initializers - Its initializers, the ones of its parent classes included.
 * @throws A `TypeError` when the class is already defined in the global registry.
 */
function holdConnection(target: CustomElementConstructor, initializers: readonly GivenInitializer[]): void {
  if (!initializers.includes(WAITING)) {
    startOnConnection(target);
    return;
  }

  const { prototype } = target as { prototype: ConnectedElement };
  wrapCallback(target, 'connectedCallback', (element, forward) => {
    // Told late, once the element was removed again (see startInjector): the connection never reaches the class, nor
    // does the disconnection that follows
    if (element[INITIALIZED] === undefined && isDetached(element)) {
      element[DEFERRED] = NEVER_READY;
      return;
    }

    // A connection held before is replaced: the one forwarded is the last one
    const waiting = element[DEFERRED] = startHeld(element, prototype);
    if (!waiting) {
      forward(element);
      return;
    }

    // Rejected, the connection is never forwarded, and the error is reported as unhandled
    waiting.then(() => {
      if (element[DEFERRED] === waiting) {
        element[DEFERRED] = undefined;
        forward(element);
      }
    });
  });
  wrapCallback(target, 'disconnectedCallback', (element, forward) => {
    if (!element[DEFERRED]) {
      forward(element);
      return;
    }

    element[DEFERRED] = undefined;
    // An element moved is connected again at once: it goes on waiting, with the values it has
    queueMicrotask(() => {
      if (isDetached(element)) {
        disposeProviders(element as Node);
      }
    });
  });
  if (DEV_MODE) {
    HOLDING_CALLBACKS.add(prototype.connectedCallback as object);
    HOLDING_CALLBACKS.add(prototype.disconnectedCallback as object);
  }
}

/**
 * Puts a callback in place of a connection callback of a class, given the one the class had, its own or the one it
 * inherits. The callbacks are read by `customElements.define`, so the class is not defined yet.
 *
 * @param target - The class.
 * @param name - The name of the callback.
 * @param call - Called for each element in its place, with the function calling the one the class had.
 * @throws A `TypeError` when the class is already defined in the global registry.
 */
function wrapCallback(target: CustomElementConstructor, name: keyof ConnectedElement, call: (element: InjectionNode, forward: (element: InjectionNode) => void) => void): void {
  // A mistake of the declaration, which a first run in development shows
  const tag = DEV_MODE ? globalThis.customElements?.getName(target) : undefined;
  if (tag) {
    throw new TypeError(`${target.name} holds initializers or waits for them, and is already defined as <${tag}>: its elements start their injector in their connectedCallback, which customElements.define reads, so apply @Provide before defining it`);
  }

  const { prototype } = target as { prototype: ConnectedElement };
  const parent = Object.getPrototypeOf(prototype) as ConnectedElement;
  const own = Object.hasOwn(prototype, name) ? prototype[name] : undefined;
  const forward = (element: InjectionNode): void => (own ?? parent[name])?.call(element as ConnectedElement);
  Object.defineProperty(prototype, name, {
    configurable: true,
    writable: true,
    value: function (this: InjectionNode): void {
      call(this, forward);
    }
  });
}

/**
 * Starts the injector of an element waiting for its injectors as it is connected (see {@link startInjector}), and gives
 * what its connection waits for (see {@link readiness}). An initializer throwing at once, its own or one of an injector
 * above it starting with it (the root of its document), holds its connection for good, as after a later failure: its
 * `disconnectedCallback` is not forwarded, since its `connectedCallback` never was.
 *
 * @param element - The element.
 * @param holding - The prototype of the class whose `connectedCallback` holds the connection (see
 *   {@link checkHeldCallbacks}).
 * @returns What its connection waits for, `undefined` when its injectors are over.
 * @throws What an initializer called at once throws, and the `TypeError` of {@link checkHeldCallbacks}.
 */
function startHeld(element: InjectionNode, holding: object): Promise<void> | undefined {
  try {
    const started = startInjector(element);
    if (DEV_MODE) {
      checkHeldCallbacks(element, holding);
    }

    return readiness(element, started);
  } catch (error) {
    element[DEFERRED] = NEVER_READY;
    throw error;
  }
}

/**
 * Checks that the classes between the class of an element and the one holding its connection hold their connection
 * callbacks too: a subclass declaring its own without passing through `@Provide` would have them called by the browser
 * at once, its `connectedCallback` before the injectors are over, its `disconnectedCallback` while never connected.
 *
 * @param element - The element, connected.
 * @param holding - The prototype of the class whose `connectedCallback` holds the connection, in the chain of the
 *   element.
 * @throws A `TypeError` naming the subclass.
 */
function checkHeldCallbacks(element: object, holding: object): void {
  for (let prototype = Object.getPrototypeOf(element) as Record<string, unknown>; prototype !== holding; prototype = Object.getPrototypeOf(prototype) as Record<string, unknown>) {
    for (const name of HELD_CALLBACKS) {
      if (Object.hasOwn(prototype, name) && !HOLDING_CALLBACKS.has(prototype[name] as object)) {
        throw new TypeError(`${(prototype.constructor as { readonly name: string }).name} declares its own ${name} and extends a class waiting for its injectors: apply @Provide to it, @Provide([]) at least, so that its callbacks wait for them too`);
      }
    }
  }
}

/**
 * Starts the injector of a node of a DOM calling no `connectedCallback` (see {@link CONNECTED}), the server: the root of
 * a document, the injector of any other node. What the initializers of an element not waiting for them reject with is
 * written with `console.error`: the page does not wait for them, and Node ends on a rejection left unhandled, as a
 * browser would only report it.
 *
 * @param node - The node entering its tree.
 * @param run - Runs each initializer: the server calls them in the runtime of the page, also the ones called once a
 *   promise settled, when the synchronous part it ran in is over.
 * @returns For a document, the promise of the initializers of its root when they do not all run at once; for an element
 *   of a class waiting for its injectors, the promise it renders after (see {@link readiness}); `undefined` otherwise.
 * @throws What an initializer called at once throws.
 */
function connected(node: InjectionNode, run: Runner = runDirectly): Promise<void> | undefined {
  if (isDocument(node)) {
    return startRoot(node, run);
  }

  const started = startInjector(node, run);
  if (waits(node)) {
    return readiness(node, started);
  }

  started?.then(undefined, logRejection);
  return undefined;
}

/**
 * Writes what the initializers of an element of the server rejected with.
 *
 * @param reason - The reason.
 */
function logRejection(reason: unknown): void {
  console.error(reason);
}

/**
 * Tells whether the elements of the class of a node connect once their injectors are over (see
 * {@link waitForInitializers}), declared by the class or a parent class.
 *
 * @param node - The node.
 * @returns `true` when they do.
 */
function waits(node: InjectionNode): boolean {
  const providers = providersOf(node);
  return !!providers && INITIALIZERS.get(providers)?.includes(WAITING) === true;
}

/**
 * Gives what the connection of an element waiting for its injectors waits for: its initializers, called once the ones
 * above it are over.
 *
 * @param node - The element, started.
 * @param started - The promise its start gave, rejected with what one of its initializers threw or rejected with.
 * @returns The promise fulfilled once they are over, rejected when one failed, never settled when its injector ended
 *   before (see {@link disposeProviders}); `undefined` when they are already over.
 */
function readiness(node: InjectionNode, started: Promise<void> | undefined): Promise<void> | undefined {
  const ready = node[INITIALIZED];
  // `undefined` when one of its initializers, all called, disposed of its providers
  if (ready === true || ready === undefined) {
    return undefined;
  }

  // What its own initializers threw comes first: the failure of the ones above names them
  return (started ?? Promise.resolve()).then(() => ready).then(over => {
    if (over === undefined) {
      // Its injector ended before it was over: it connects at its next connection. A new promise, never the one of the
      // module: a promise that never settles keeps for good the reactions added to it, and through them the element, its
      // tree and what waits for it
      return new Promise<void>(() => undefined);
    }

    if (!over) {
      throw new Error(!DEV_MODE ? `${describe(node)}: initializers failed` : `The initializers of ${describe(node)}, or of the injectors above it, failed: it waits for them to connect, so it is never connected`);
    }
  });
}

/**
 * Starts the injector of a node as it is connected, once (see {@link provideInitializer}): calls the initializers of its
 * class once the injector above it is over, the root of its document started first. A node already started, as an
 * element moved, or without initializers does nothing, but one still waiting looks at what is above its new place; nor
 * does one already out of its tree: the browser tells an element of its connection late when the `connectedCallback` of
 * another one removed it meanwhile, and its initializers would find the values of the root. It starts at its next
 * connection.
 *
 * @param node - The node.
 * @param run - Runs each initializer (see {@link connected}).
 * @returns The promise of the initializers when they do not all run at once, rejected with what one of them throws or
 *   rejects with; `undefined` when they ran.
 * @throws What an initializer called at once throws.
 */
function startInjector(node: InjectionNode, run: Runner = runDirectly): Promise<void> | undefined {
  // Moved while it waited for an injector above, it may have another one above it now, and the old one may never be over
  node[LOOK_AGAIN]?.();
  const providers = node[INITIALIZED] === undefined ? providersOf(node) : null;
  const initializers = providers && INITIALIZERS.get(providers);
  return initializers && !isDetached(node) ? start(node, initializers, NODE_STARTS, aboveOf(node), run) : undefined;
}

/**
 * Starts the root of a document, once: calls the initializers given to the root (see {@link provideInitializer}).
 *
 * @param root - The document.
 * @param run - Runs each initializer (see {@link connected}).
 * @returns The promise of the initializers when they do not all run at once, rejected with what one of them throws or
 *   rejects with; `undefined` when they ran, there is none or the root already started.
 * @throws What an initializer called at once throws.
 */
function startRoot(root: InjectionNode, run: Runner = runDirectly): Promise<void> | undefined {
  const initializers = rootProviders && INITIALIZERS.get(rootProviders);
  return initializers && !rootStarts.has(root) ? start(root, initializers, ROOT_STARTS, undefined, run) : undefined;
}

/**
 * Tells how the injector above a node is: the closest ancestor started, which waited for the ones above it, else the
 * root of its document, started then. An ancestor not defined yet holding a shadow root, a component the server
 * rendered whose module is not evaluated yet, is waited for: the injectors below it start once it is defined, and
 * started, if it holds initializers.
 *
 * N.B. Deliberate: only a host of a shadow root is waited for, since a custom element never defined, a tag kept as a
 * container, has none, and would keep the injectors below it from starting for good. The holder of a `@@portal` has one
 * and is never defined: {@link isPending} leaves it out.
 *
 * @param node - The node.
 * @returns Whether the injector above is over, `undefined` when there is none; a promise when it is to be waited for,
 *   after which the node looks above it again, whatever it is fulfilled with.
 * @throws What an initializer of the root called at once throws.
 */
function aboveOf(node: InjectionNode): Started | undefined {
  checkOwners();
  let top = node;
  let current = parentOf(node);
  while (current) {
    const started = current[INITIALIZED];
    if (started !== undefined) {
      return typeof started === 'object' ? lookAgain(node, started) : started;
    }

    if (current.shadowRoot && isPending(current)) {
      return definitionAbove(node, registryOf(current)!, current.localName!);
    }

    top = current;
    current = parentOf(current);
  }

  const root = rootOf(top);
  startRoot(root);
  const started = rootStarts.get(root);
  return typeof started === 'object' ? lookAgain(node, started) : started;
}

/**
 * Waits for an injector above a node to be over, or for the node to be connected again, in another place maybe (see
 * {@link startInjector}): the injector above its old place may never be over.
 *
 * @param node - The node waiting.
 * @param above - The promise of the injector above; without it, something else calls the function kept in the node.
 * @returns The promise fulfilled when the node is to look above it again.
 */
function lookAgain(node: InjectionNode, above?: Promise<unknown>): Promise<undefined> {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  node[LOOK_AGAIN] = resolve as () => void;
  void above?.then(resolve as () => void);
  return promise;
}

/**
 * Waits for an ancestor of a node to be defined, or for the node to be connected again (see {@link lookAgain}).
 *
 * N.B. Deliberate, to save memory: the promise of the registry never settles for a component never defined, a static one
 * or one whose module did not load, and keeps for good what is waiting on it. So it reaches the node through a
 * `WeakRef`, and the node alone holds what goes on: removed from the page, it is collected with its tree. Do not chain
 * on the promise of the registry a function naming the node, nor create {@link resumeOnDefinition} here, where it would
 * share its scope with the one that does.
 *
 * @param node - The node waiting.
 * @param registry - The registry defining the ancestor.
 * @param localName - The tag name of the ancestor.
 * @returns The promise fulfilled when the node is to look above it again.
 */
function definitionAbove(node: InjectionNode, registry: CustomElementRegistry, localName: string): Promise<undefined> {
  void registry.whenDefined(localName).then(resumeOnDefinition(new WeakRef(node)));
  return lookAgain(node);
}

/**
 * Creates the function a registry calls once it defines the ancestor a node waits for (see {@link definitionAbove}).
 *
 * @param waiting - The node, held weakly.
 * @returns The function, which does nothing for a node collected meanwhile.
 */
function resumeOnDefinition(waiting: WeakRef<InjectionNode>): () => void {
  return () => waiting.deref()?.[LOOK_AGAIN]?.();
}

/**
 * Calls the initializers of an injector starting, in their order (see {@link callFrom}), once the injector above it is
 * over: at once when it is, never when it failed. It is marked started before: none is called again, from the lookups
 * they make nor once one failed.
 *
 * @param owner - The node, or the document for the root.
 * @param initializers - The initializers.
 * @param starts - Where the injector tells it started, and how the one above it is once it waited.
 * @param above - Whether the injector above is over, `undefined` when there is none: given apart, so that the bundle of
 *   an application starting roots alone leaves out what waits for it.
 * @param run - Runs each initializer (see {@link connected}).
 * @returns The promise of the initializers when they do not all run at once, rejected with what one of them throws or
 *   rejects with, fulfilled when the injector above failed; `undefined` when they ran or never run.
 * @throws What an initializer called at once throws.
 */
function start(owner: InjectionNode, initializers: readonly GivenInitializer[], starts: Starts, above: Started | undefined, run: Runner): Promise<void> | undefined {
  if (above === false) {
    starts.set(owner, false);
    return undefined;
  }

  let error: { readonly reason: unknown } | undefined;
  const fail = (reason: unknown): false => {
    error = { reason };
    return false;
  };
  let ready: Promise<boolean | undefined> | undefined;
  // Read once a promise settles, when it is assigned: an injector ended or started again meanwhile goes no further
  const current = (): boolean => starts.get(owner) === ready;
  // One with initializers left whose node was removed meanwhile ends here, and starts again at its next connection: out
  // of its tree they would find the values of the root, which the node would keep once it is back
  const goesOn = (left: boolean): boolean => {
    if (left && current() && isDetached(owner)) {
      starts.set(owner, undefined);
    }

    return current();
  };
  const after = (): boolean | undefined | Promise<boolean | undefined> => {
    if (!goesOn(true)) {
      return undefined;
    }

    // What it waited for may have ended before it was over, and the node may have been moved: the injector above it now
    // tells (only a node waits for one, never a root)
    const over = starts.above?.(owner) ?? true;
    return typeof over === 'object' ? over.then(after) : over && callAfter(owner, initializers, 0, goesOn, fail, run);
  };
  starts.set(owner, true);
  if (above === undefined || above === true) {
    try {
      ready = callFrom(owner, initializers, 0, goesOn, fail, run);
    } catch (reason) {
      starts.set(owner, false);
      throw reason;
    }
  } else {
    ready = above.then(after).catch(fail);
  }

  if (!ready) {
    return undefined;
  }

  starts.set(owner, ready);
  // Settled, the injector keeps whether it is over, so that the injectors below starting later do not wait
  void ready.then(over => {
    if (current()) {
      // Current, it did not end
      starts.set(owner, over as boolean);
    }
  });
  return ready.then(() => {
    if (error) {
      throw error.reason;
    }
  });
}

/**
 * Calls initializers from one of them, each one once the previous is over: the synchronous ones at once, the ones after
 * an initializer returning a promise once it is fulfilled.
 *
 * @param owner - The node, or the document for the root.
 * @param initializers - The initializers.
 * @param from - The index of the first one to call.
 * @param goesOn - Tells whether to go on after a promise: the injector is still the one that called them and, given that
 *   some are left to call, its node is still in its tree.
 * @param fail - Keeps what an initializer after a promise threw or rejected with, and gives `false`.
 * @param run - Runs each initializer (see {@link connected}).
 * @returns The promise telling whether the initializers after the first that returned a promise are all over, never
 *   rejected, fulfilled with `undefined` when the injector ended meanwhile; `undefined` when there is none.
 * @throws What an initializer called at once throws.
 */
function callFrom(owner: InjectionNode, initializers: readonly GivenInitializer[], from: number, goesOn: (left: boolean) => boolean, fail: (reason: unknown) => false, run: Runner): Promise<boolean | undefined> | undefined {
  for (let i = from; i < initializers.length; i++) {
    const result = run(() => callInitializer(owner, initializers[i]));
    if (typeof (result as Partial<PromiseLike<unknown>> | null | undefined)?.then === 'function') {
      const next = i + 1;
      return Promise.resolve(result).then(() => goesOn(next < initializers.length) ? callAfter(owner, initializers, next, goesOn, fail, run) : undefined, fail);
    }
  }

  return undefined;
}

/**
 * Calls initializers from one of them once a promise settled (see {@link callFrom}), keeping what one throws.
 *
 * @param owner - The node, or the document for the root.
 * @param initializers - The initializers.
 * @param from - The index of the first one to call.
 * @param goesOn - Tells whether they go on after a promise (see {@link callFrom}).
 * @param fail - Keeps what an initializer threw or rejected with, and gives `false`.
 * @param run - Runs each initializer (see {@link connected}).
 * @returns Whether they are all over, or the promise telling it.
 */
function callAfter(owner: InjectionNode, initializers: readonly GivenInitializer[], from: number, goesOn: (left: boolean) => boolean, fail: (reason: unknown) => false, run: Runner): boolean | Promise<boolean | undefined> {
  try {
    return callFrom(owner, initializers, from, goesOn, fail, run) ?? true;
  } catch (reason) {
    return fail(reason);
  }
}

/**
 * Calls an initializer with the node providing it as the one {@link inject} looks from.
 *
 * @param owner - The node, or the document for the root.
 * @param provider - The initializer.
 * @returns What the initializer returns.
 * @throws What the initializer throws.
 */
function callInitializer(owner: InjectionNode, provider: GivenInitializer): unknown {
  const previous = creator;
  creator = owner;
  try {
    // The callback receives the node as the public type says, which is a node of the server DOM on the server
    return untracked(() => provider.initializer(owner as Node));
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
  // The root of a document is the level of the document: nothing is above it
  const root = isDocument(node);
  let top = node;

  try {
    let current = root ? null : flags & SKIP_SELF ? parentOf(node) : node;
    while (current) {
      // A node given an injector out of the DOM pushes its own value, then the ones of the injectors it reads
      findIn(current, token, true);
      top = current;
      current = flags & SELF ? null : parentOf(current);
    }

    if (DEV_MODE && !root && !(flags & SELF)) {
      watchUndefinedAncestors(node, flags & SKIP_SELF ? parentOf(node) : node, null, token);
    }

    if (root ? !(flags & SKIP_SELF) : !(flags & SELF)) {
      const value = findInRoot(rootOf(top), token);
      if (value !== NOT_FOUND) {
        mergedLevels.push(value);
      }
    }

    let length = 0;
    for (let i = base; i < mergedLevels.length; i++) {
      const level = mergedLevels[i];
      length += Array.isArray(level) ? level.length : 1;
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
  let values = rootValues.get(root);
  const known = values?.get(token);
  if (values?.has(token) && !(known instanceof PartialElements)) {
    return known === CREATING ? throwCircular(token) : known;
  }

  const provider = rootProviderOf(token);
  if (!provider) {
    return NOT_FOUND;
  }

  if (!values) {
    values = new Map();
    rootValues.set(root, values);
    if (SERVER) {
      installDisposal();
    }
  }

  const multiple = rootMultipleOf(token);
  const partial = multiple ? (known as PartialElements | undefined) ?? new PartialElements(new Array<unknown>(countOfToken(multiple, token)), 0) : undefined;
  values.set(token, CREATING);
  try {
    const created = partial ? collectAtRoot(root, multiple!, token, partial) : create(root, provider, token);
    if (!partial && isAlias(provider)) {
      values.delete(token);
    } else {
      values.set(token, created);
    }

    return created;
  } catch (error) {
    if (partial?.created) {
      values.set(token, partial);
    } else {
      values.delete(token);
    }

    throw error;
  }
}

/**
 * Creates the array of a multiple token the root gives: the value of each provider of the token given to the root, in
 * their order, the ones created before an injection that threw kept.
 *
 * @param root - The document.
 * @param providers - The providers of the root.
 * @param token - The token.
 * @param partial - The elements, the ones created first, counted as each one is created.
 * @returns The array, frozen.
 * @throws What creating a value throws.
 */
function collectAtRoot(root: InjectionNode, providers: readonly GivenProvider[], token: Token<unknown>, partial: PartialElements): readonly unknown[] {
  let index = 0;
  for (let i = 0; i < providers.length; i++) {
    if (tokenOf(providers[i]) === token) {
      if (index === partial.created) {
        partial.elements[index] = create(root, providers[i], token);
        partial.created++;
      }

      index++;
    }
  }

  return Object.freeze(partial.elements);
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
    if (!createsValue(rootProviderOf(token) as GivenProvider | ProviderRecord)) {
      return errors;
    }

    forget(value);
    return disposeValue(value, errors);
  }

  // Only the elements created before one threw, when it did
  const elements = value instanceof PartialElements ? value.elements : value as readonly unknown[];
  const created = value instanceof PartialElements ? value.created : elements.length;
  forget(elements);
  let next = 0;
  for (let i = 0; i < providers.length && next < created; i++) {
    const provider = providers[i];
    if (tokenOf(provider) === token) {
      if (createsValue(provider)) {
        forget(elements[next]);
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
    /*
      Necessary cast because typescript is not capable of inferring that factory
      field is not undefined on the token object even if the condition has just checked
      that
    */ 
    return token.factory ? token as ProviderRecord : null;
  }

  // Safe assertion, if root class has the token it is an instance for sure
  return ROOT_CLASSES.has(token) ? token as new () => unknown : null;
}

/**
 * Tells whether a provider gives the value of another token (`existing`), which is never kept as its own: the lookup of
 * that token gives it each time, so the alias follows a disposal of the value, and a new one created after it.
 *
 * @param provider - The provider.
 * @returns Whether it is an alias.
 */
function isAlias(provider: GivenProvider | ProviderRecord): boolean {
  return typeof provider !== 'function' && (provider as ProviderFields).existing !== undefined;
}

/**
 * Tells whether an injector holds values of a fixture: the ones of its providers, or the ones created from them.
 *
 * @param injector - The injector.
 * @returns Whether the fixture of its parent holds it.
 */
function isOfFixture(injector: InjectionNode): boolean {
  const fixture = FIXTURE_PROVIDERS!.get(injector.parentNode!);
  return fixture !== undefined && Array.from<unknown>(fixture.injectors.values()).includes(injector);
}

/**
 * Creates the value of a provider: a value received as it is; any other one with the node as the one {@link inject}
 * looks from, and untracked: the value is created once, for all, whichever effect asks for it first.
 *
 * @param owner - The node providing the value, or the document for the root.
 * @param provider - The provider.
 * @param token - The token being created, which names a circular dependency.
 * @returns The value.
 * @throws What the class, the factory or the lookup of the existing token throws.
 */
function create(owner: InjectionNode, provider: GivenProvider | ProviderRecord, token: Token<unknown>): unknown {
  const record = provider as ProviderFields;
  if (typeof provider !== 'function' && !createsValue(provider) && record.existing === undefined) {
    return remember(record.value);
  }

  // The providers a test gives to a fixture create their values as the ones of its component do
  if (DEV_MODE && owner.parentNode && isOfFixture(owner)) {
    owner = owner.parentNode;
  }

  const previous = creator;
  creator = owner;
  creating.push(token);
  try {
    return untracked(() => {
      if (typeof provider === 'function') {
        return new provider();
      }

      if (record.existing !== undefined) {
        return lookup(owner, record.existing, 0);
      }

      if (record.class !== undefined) {
        return new record.class();
      }

      // The factory receives the node as the public type says, which is a node of the server DOM on the server; it may
      // give again an object a disposal forgot, as a constant of a module
      return remember(record.factory!(owner as Node));
    });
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
 * Throws the error of a token no provider gives, unless the injection is optional. In development it names the values
 * being created that led to the token, and the first ancestor of the node that is a custom element not defined yet,
 * whose providers may be the ones missing.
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

  const path = DEV_MODE && creating.length > 0 ? ` (${creating.concat(token).map(nameOf).join(' → ')})` : '';
  const pending = DEV_MODE ? findUndefinedAncestor(node) : undefined;
  const hint = DEV_MODE && pending ? `: <${pending}>, above it, is not defined yet, and once it is the value can be injected with inject(node, token)` : '';
  throw new Error(`No provider of ${nameOf(token)} for ${describe(node)}${path}${hint}${DEV_MODE ? otherCopy() : ''}`);
}

/**
 * Finds the first ancestor of a node that is a custom element not defined yet in its registry.
 *
 * @param node - The node.
 * @returns The tag name of the ancestor, `undefined` when there is none.
 */
function findUndefinedAncestor(node: InjectionNode): string | undefined {
  let current = parentOf(node);
  while (current) {
    if (isPending(current)) {
      return current.localName;
    }

    current = parentOf(current);
  }

  return undefined;
}

/**
 * Warns, in development, of the ancestors a lookup passed by before their class was defined, once they are and declare a
 * provider of the token: the injection keeps the value found further up, or none, for good and in silence. An element
 * whose class gives nothing of the token, or never defined (a tag kept as a container), is not told.
 *
 * @param node - The node the value is injected into.
 * @param start - The node the lookup started from.
 * @param end - The node giving the value, `null` when it came from the root or no provider gave one.
 * @param token - The token.
 */
function watchUndefinedAncestors(node: InjectionNode, start: InjectionNode | null, end: InjectionNode | null, token: Token<unknown>): void {
  for (let current = start; current && current !== end; current = parentOf(current)) {
    const registry = registryOf(current);
    if (!registry || !isPending(current)) {
      continue;
    }

    const localName = current.localName!;

    // Text alone is kept until the definition, once for all the elements injecting the token alike: never a node
    const message = `${describe(node)} injected ${nameOf(token)} before <${localName}>, which provides it, was defined: it did not get its value, and keeps the one found further up, or none. Define <${localName}> before the elements inside it, or inject the value once it is defined (customElements.whenDefined)`;
    if (WATCHED_INJECTIONS.has(message)) {
      continue;
    }

    WATCHED_INJECTIONS.add(message);
    // Rejected for a name of SVG or MathML with a hyphen (`font-face`)
    registry.whenDefined(localName).then(() => {
      if (indexOfToken(classProvidersOf(registry.get(localName)!) ?? [], token) !== -1) {
        console.warn(message);
      }
    }, () => undefined);
  }
}

/**
 * Tells whether a node is a custom element whose class is not defined yet. The holder of a `@@portal`, never defined, is
 * not one (see {@link OWNER}).
 *
 * N.B. The type of the name is read first: a form and a document give their elements by name before their own properties,
 * so an element of the page may be their `localName`.
 *
 * @param node - The node.
 * @returns Whether its class is still to be defined.
 */
function isPending(node: InjectionNode): boolean {
  const { localName } = node;
  return typeof localName === 'string' && localName.includes('-') && !node[OWNER] && !registryOf(node)?.get(localName);
}

/**
 * Gives the registry defining a custom element: the one of its tree, else the global one.
 *
 * @param node - The element.
 * @returns The registry, `undefined` where there is none.
 */
function registryOf(node: InjectionNode): CustomElementRegistry | undefined {
  return node.customElementRegistry ?? globalThis.customElements;
}

/**
 * Gives the node the lookup goes on from: the parent of a node, the host of a shadow root. From a dialog of `openDialog`
 * and a component `createComponent` appends out of its owner it is their owner, and from the holder of a `@@portal` the
 * place its content is written in (see {@link OWNER}).
 *
 * N.B. The parent in the tree the node is declared in, not the slot showing it: an element projected into a component
 * finds the providers of the component, not the ones of the elements around the slot in its shadow root.
 *
 * @param node - The node.
 * @returns The node, `null` at the top of a tree.
 */
function parentOf(node: InjectionNode): InjectionNode | null {
  if (ownersGiven && node[OWNER]) {
    return node[OWNER];
  }

  const parent = unshadowed(node, 'parentNode', PARENT_NODE) as InjectionNode | null | undefined;
  if (parent) {
    return parent;
  }

  // Read as it is: an element named `nodeType` is not the number of a fragment
  if (node.nodeType === DOCUMENT_FRAGMENT_NODE) {
    return node.host ?? null;
  }

  // A component of a DOM a test emulates, rendered by the server, is in no tree of that DOM: `@xaendar/ssr` places it
  // with a property of its own. Never the property of a form nor of a document, which has no `localName`: it may be an
  // element named after it
  const { localName } = node;
  return SERVER && typeof localName === 'string' && localName !== 'form' ? node.parentNode ?? null : null;
}

/**
 * Reads whether an element of the page may hold the node the lookups go on from (see {@link ownersGiven}), called as a
 * walk up the tree starts.
 */
function checkOwners(): void {
  ownersGiven ||= (globalThis as Record<symbol, unknown>)[OWNER] === true;
}

/**
 * Reads a property of a node through the accessor of `Node`, which no element named after it shadows; the property
 * itself where the DOM has no such accessor, as the one of the server, and for what is no node of it.
 *
 * N.B. Deliberate: a form and a document give their elements by name before their own properties, so a control named
 * `parentNode` would be the parent of its form, and the lookup would turn for good between the two. Reading every node
 * this way costs less than telling the ones a name may shadow.
 *
 * @param node - The node.
 * @param name - The property.
 * @param read - Its accessor, `undefined` where the DOM has none.
 * @returns Its value.
 */
function unshadowed(node: InjectionNode, name: UnshadowedName, read: (() => unknown) | undefined): unknown {
  if (!read) {
    return node[name];
  }

  return node instanceof NODE! ? read.call(node) : foreign(node, name, read);
}

/**
 * Reads a property of a node which is no `Node` of this page (see {@link unshadowed}): a node created by the document of
 * an iframe is one of its own window, read by the accessor of this page all the same, and named elements shadow its
 * properties too. The property itself for an injector out of the DOM and a node of another DOM, which the accessor
 * refuses or knows nothing of.
 *
 * @param node - The node.
 * @param name - The property.
 * @param read - The accessor of this page.
 * @returns Its value.
 */
function foreign(node: InjectionNode, name: UnshadowedName, read: () => unknown): unknown {
  let value: unknown;
  // An injector out of the DOM is told first: an accessor throwing at each lookup from one would cost much more
  if (node.nodeType !== 0) {
    try {
      value = read.call(node);
    } catch {
      // No node of a page: its property is read below
    }
  }

  return value === undefined ? node[name] : value;
}

/**
 * Finds the accessor of a property of `Node`.
 *
 * @param name - The property.
 * @returns The accessor, `undefined` where the DOM has none.
 */
function accessorOf(name: UnshadowedName): (() => unknown) | undefined {
  return NODE && Object.getOwnPropertyDescriptor(NODE.prototype, name)?.get;
}

/**
 * Tells whether a node is a document, an element of it named `nodeType` notwithstanding.
 *
 * @param node - The node.
 * @returns Whether it is one.
 */
function isDocument(node: InjectionNode): boolean {
  return unshadowed(node, 'nodeType', NODE_TYPE) === DOCUMENT_NODE;
}

/**
 * Tells whether a node is out of its tree, an element of it named `isConnected` notwithstanding (see
 * {@link unshadowed}). The accessor is found for such an element alone.
 *
 * @param node - The node.
 * @returns Whether it is, `false` for a node which does not tell.
 */
export function isDetached(node: InjectionNode): boolean {
  const isConnected: unknown = node.isConnected;
  return (isConnected && isConnected !== true ? unshadowed(node, 'isConnected', accessorOf('isConnected')) : isConnected) === false;
}

/**
 * Gives the root of the node at the top of a tree: the document itself, the document of a node out of it, or the root
 * of the nodes without a document.
 *
 * @param top - The node at the top of the tree.
 * @returns The root.
 */
function rootOf(top: InjectionNode): InjectionNode {
  // Its accessor is found here, unlike the ones of the walk: only a tree out of its document gets this far
  return isDocument(top) ? top : (unshadowed(top, 'ownerDocument', accessorOf('ownerDocument')) as InjectionNode | null | undefined) ?? DETACHED_ROOT;
}

/**
 * Adds the providers given to a class or to the root after the ones it has, the initializers apart (see
 * {@link INITIALIZERS}). Their shape is checked by their types (see `ProvidersOf`), and in development by
 * {@link checkShape}.
 *
 * @param current - The providers it has, the ones of the parent classes for a class, `null` when it has none.
 * @param given - The providers given, and the initializers among them.
 * @returns The providers it ends up with, without the initializers: a new list.
 * @throws A `TypeError`, in development, for a provider of another shape, and for a token given both as elements and as
 *   a whole value.
 */
function mergeProviders(current: readonly GivenProvider[] | null, given: readonly (GivenProvider | GivenInitializer)[]): readonly GivenProvider[] {
  const providers = new Array<GivenProvider>();
  const initializers = new Array<GivenInitializer>();
  for (const entry of given) {
    if (DEV_MODE) {
      checkShape(entry);
    }

    if (isInitializer(entry)) {
      initializers.push(entry);
    } else {
      providers.push(entry);
    }
  }

  const merged = current ? current.concat(providers) : providers;
  if (DEV_MODE) {
    markCopy();
    checkMultiple(merged);
  }

  if (SERVER) {
    installDisposal();
  }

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
function classProvidersOf(target: object | null | undefined): readonly GivenProvider[] | null {
  if (!target) {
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
 * Gives the providers of a node: the ones of its class (see `@Provide`), read from its prototype, since a form gives a
 * control named `constructor` before its class.
 *
 * @param node - The node.
 * @returns The providers, `null` when it has none.
 */
function providersOf(node: InjectionNode): readonly GivenProvider[] | null {
  return classProvidersOf((Object.getPrototypeOf(node) as InjectionNode | null)?.constructor);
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
 * Checks that an entry of a list of providers is a class, an initializer, or an object naming its token and one way to
 * have the value, which the types cannot tell to plain JavaScript: read as they are, a missing token matches nothing,
 * and a value written under another name is `undefined`.
 *
 * @param entry - The entry.
 * @throws A `TypeError` for anything else.
 */
function checkShape(entry: GivenProvider | GivenInitializer): void {
  if (typeof entry === 'function' || (entry && isInitializer(entry))) {
    return;
  }

  const fields = entry ? `{ ${Object.keys(entry).join(', ')} }` : String(entry);
  if (!entry?.token) {
    throw new TypeError(`A provider has no token: ${fields}. A class or a token which is undefined comes from a module not evaluated yet, when two modules import each other: declare it in a module of its own`);
  }

  const { class: Class, existing, factory, value } = entry as ProviderFields;
  const ways = [value, Class, factory, existing].filter(way => way !== undefined).length;
  if (ways > 1 || (ways === 0 && !('value' in entry))) {
    throw new TypeError(`The provider of ${nameOf(entry.token)} is ${fields}: give it one of value, class, factory and existing, the last three not undefined`);
  }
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
  return typeof provider === 'function' || (provider as ProviderFields).class !== undefined || (provider as ProviderFields).factory !== undefined;
}

/**
 * Records an object or a function among the values forgotten (see {@link forgottenValues}), created at the first one.
 *
 * @param value - The value forgotten.
 */
function forget(value: unknown): void {
  if ((typeof value === 'object' && value !== null) || typeof value === 'function') {
    (forgottenValues ??= new WeakSet()).add(value);
  }
}

/**
 * Takes a value a provider gives again out of the values forgotten (see {@link forgottenValues}): the accessors holding
 * it keep it.
 *
 * @param value - The value given.
 * @returns The value.
 */
function remember(value: unknown): unknown {
  if (forgottenValues !== null) {
    forgottenValues.delete(value as object);
  }

  return value;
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
      untracked(() => dispose.call(value));
    } catch (error) {
      return errors ? errors.concat([error]) : [error];
    }
  }

  return errors;
}

/**
 * Tells whether an entry of a list of providers is an initializer (see {@link provideInitializer}): an object without
 * a token holding the callback.
 *
 * @param entry - The entry.
 * @returns `true` when it is.
 */
function isInitializer(entry: GivenProvider | GivenInitializer): entry is GivenInitializer {
  return typeof entry === 'object' && 'initializer' in entry;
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
 * @returns `<tag-name>` for an element, `the document` for a document, `an injector out of the DOM` for one (see
 *   {@link createInjector}, whose type of node is 0), `the node` for anything else.
 */
function describe(node: InjectionNode): string {
  const { localName, nodeType } = node;
  if (localName) {
    return `<${localName}>`;
  }

  return nodeType === DOCUMENT_NODE ? 'the document' : nodeType === 0 ? 'an injector out of the DOM' : 'the node';
}

/**
 * Lists the providers an injection from a node finds, for the devtools: a level per element declaring some, from the
 * node up, the injectors out of the DOM given to it after its own, the root last. Nothing is created: a provider whose
 * value no injection asked for is listed without one. The factory of a `DIToken` and a class declared
 * `@ProvideIn('root')`, which nothing lists, appear at the root once their value exists.
 *
 * @param node - The node.
 * @returns The levels giving at least one provider.
 */
export function inspectProviders(node: Node): ProviderLevel[] {
  const levels = new Array<ProviderLevel>();
  const known = new Set<Token<unknown>>();
  checkOwners();
  let top = node as InjectionNode;
  for (let current: InjectionNode | null = top; current && !isDocument(current); current = parentOf(current)) {
    top = current;
    inspectLevel(levels, 'element', current, current, known);
    // An injector the chain of an ancestor reaches too is read there, as the lookups do
    const first = current[LINKED]?.injector;
    const end = first ? endOfChain(current, first) : null;
    for (let injector = first; injector instanceof OutOfDomInjector && injector !== end; injector = injector.parentNode) {
      inspectLevel(levels, 'injector', current, injector, known);
    }
  }

  const root = rootOf(top);
  const values = rootValues.get(root);
  const given = rootProviders ?? [];
  const created = [...values?.keys() ?? []].filter(token => indexOfToken(given, token) === -1);
  // Each of them has a provider at the root, which created its value
  const providers = [...given.map((provider, index) => inspectProvider(given, index, readRootValue(given, index, values), known)), ...created.map(token => toInspected(token, rootProviderOf(token)!, false, known.has(token), valueAtRoot(token, values)))];
  if (providers.length) {
    levels.push({ kind: 'root', node: root as unknown as Node, providers });
  }

  return levels;
}

/**
 * Adds the level of a node or of an injector out of the DOM, when it has providers.
 *
 * @param levels - The levels.
 * @param kind - What the level is.
 * @param node - The element shown.
 * @param injector - What holds the values: the element, or the injector.
 * @param known - The tokens the levels below give, which get the ones of this level.
 */
function inspectLevel(levels: ProviderLevel[], kind: 'element' | 'injector', node: InjectionNode, injector: InjectionNode, known: Set<Token<unknown>>): void {
  const providers = providersOf(injector);
  if (providers?.length) {
    const state = holdsOne(providers) ? [injector[STATE]] : injector[STATE] as readonly unknown[] | undefined;
    levels.push({ kind, node: node as unknown as Node, providers: providers.map((_provider, index) => inspectProvider(providers, index, state?.[index], known)) });
    providers.forEach(provider => known.add(tokenOf(provider)));
  }
}

/**
 * Describes a provider of a list.
 *
 * @param providers - The list.
 * @param index - The index of the provider.
 * @param value - What the level keeps for it.
 * @param known - The tokens the levels below give.
 * @returns The description.
 */
function inspectProvider(providers: readonly GivenProvider[], index: number, value: unknown, known: ReadonlySet<Token<unknown>>): InspectedProvider {
  const provider = providers[index];
  const token = tokenOf(provider);
  const multi = isMultiple(provider, token);
  return toInspected(token, provider, multi, known.has(token) || (!multi && indexOfToken(providers, token) !== index), value);
}

/**
 * Gives the value the root keeps for a provider given to it: its element of the array, for a multiple token.
 *
 * @param providers - The providers given to the root.
 * @param index - The index of the provider.
 * @param values - The values of the root, `undefined` when none exists.
 * @returns The value, `undefined` when it does not exist.
 */
function readRootValue(providers: readonly GivenProvider[], index: number, values: ReadonlyMap<Token<unknown>, unknown> | undefined): unknown {
  const token = tokenOf(providers[index]);
  const value = valueAtRoot(token, values);
  if (!isMultiple(providers[index], token)) {
    return value;
  }

  const elements = value instanceof PartialElements ? value.elements : value;
  // The elements of the array are the providers of the token, in their order
  return Array.isArray(elements) ? (elements as readonly unknown[])[countOfToken(providers.slice(0, index), token)] : NOT_CREATED;
}

/**
 * Gives the value the root keeps for a token, as a node keeps its own ones.
 *
 * @param token - The token.
 * @param values - The values of the root, `undefined` when none exists.
 * @returns The value, {@link NOT_CREATED} when it does not exist, {@link UNDEFINED} when it is `undefined`.
 */
function valueAtRoot(token: Token<unknown>, values: ReadonlyMap<Token<unknown>, unknown> | undefined): unknown {
  const value = values?.get(token);
  return value === undefined && values?.has(token) ? UNDEFINED : value ?? NOT_CREATED;
}

/**
 * Describes a provider.
 *
 * @param token - Its token.
 * @param provider - The provider.
 * @param multi - Whether it gives one element of an array.
 * @param hidden - Whether another one is found before it.
 * @param value - What the level keeps for it.
 * @returns The description.
 */
function toInspected(token: Token<unknown>, provider: GivenProvider | ProviderRecord, multi: boolean, hidden: boolean, value: unknown): InspectedProvider {
  const { class: Class, existing, factory } = provider as ProviderFields;
  // By what the fields hold, in the order `create` reads them (see ProviderFields)
  const kind = typeof provider === 'function' ? 'class' : existing !== undefined ? 'existing' : Class !== undefined ? 'class' : factory !== undefined ? 'factory' : 'value';
  const created = value !== undefined && value !== NOT_CREATED && value !== CREATING;
  // The value given exists before any injection asks for it
  return { token: token instanceof DIToken ? token.description : token.name, kind, multi, hidden, created: created || kind === 'value', value: kind === 'value' ? (provider as ProviderFields).value : created && value !== UNDEFINED ? value : undefined };
}
