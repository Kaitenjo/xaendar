import type { NoArgsVoidFunction } from '@xaendar/types';
import type { _ReactivityHost } from '../../types/reactivity-host.type';
import type { _ResourceEntry, _ServerResource } from '../../types/server-resource.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { HYDRATION } from '../../utils/hydration-flag/hydration-flag.util';
import { getReactivityHost } from '../../utils/reactivity-host/reactivity-host.util';
import { trackResourceRun } from '../../utils/resource-testing/resource-testing.util';
import { toJson } from '../../utils/to-json/to-json.util';
import { effect } from '../effect/effect';
import { NODE } from '../node/node.symbol';
import type { EffectOwner } from '../types/effect-owner.type';
import type { ReadonlyResource, Resource, ResourceLoader, ResourceOptions, ResourceStatus } from '../types/resource.type';

/**
 * The options of the version signal of every resource: never equal, so that each change of the resource tells its
 * readers, whatever it changed.
 */
const VERSION = { equals: (): boolean => false };

/**
 * What runs a resource whose `owner` is `null`: the standalone `effect()`, which lives until it is disposed.
 */
const STANDALONE: EffectOwner = { effect };

/**
 * The resources whose status or error was read, in development only: the failures of the others are written on the console
 * (see {@link reportUnread}).
 */
const READ_RESOURCES = DEV_MODE ? /* @__PURE__ */ new WeakSet<ResourceNode>() : undefined;

/**
 * The class of the resources, defined by the first resource created (see {@link defineResourceClass}).
 */
let ResourceClass: ReturnType<typeof defineResourceClass> | undefined;

/**
 * Defines the class of the resources, a subclass of `Signal.State`, once: the node of a resource is the signal its
 * readers depend on, a version set at each change, and holds the state of the resource in its fields.
 *
 * The class is defined by the first resource instead of at module level, since `Signal` is installed by `loadSignals()`:
 * the modules of the package do not need it until they create a signal.
 *
 * N.B. Deliberate, to save memory: a resource is one signal whatever it exposes (value, status, error), its fields read
 * after the signal, instead of one signal per field or a snapshot object per change. A reader of the value runs again
 * when the status changes too, which writes the DOM only when what it shows differs. The node is also the options of
 * its effect (`onCleanup`), so that no object holds them. Do not split it into signals, nor give it a separate options
 * object.
 *
 * @returns The class.
 */
function defineResourceClass() {
  return class ResourceNode extends Signal.State<undefined> {
    /**
     * Gives the params to load, `undefined` for none: read by the effect of the resource, which tracks it.
     */
    public readonly params: () => unknown;
    /**
     * Loads the value for params.
     */
    public readonly loader: ResourceLoader<unknown, unknown>;
    /**
     * The options the resource was created with.
     */
    public readonly options: ResourceOptions<unknown, unknown>;
    /**
     * The function the effect of the resource runs, and the `onCleanup` it calls when it is disposed (see {@link step}),
     * read as the options of the effect.
     */
    public readonly onCleanup: NoArgsVoidFunction;
    /**
     * Where the resource stands.
     */
    public status: ResourceStatus = 'idle';
    /**
     * The value of the resource.
     */
    public value: unknown;
    /**
     * Whether {@link value} was loaded or set, instead of being the default one: a `reload()`, or new params with
     * `keepValue`, keep it only then, being `loading` as the first load until one succeeds.
     */
    public filled = false;
    /**
     * What the loader threw or rejected with: read only while the status is `error`, kept during a `reload()` that an
     * interruption may take back to `error`.
     */
    public error: unknown;
    /**
     * The status a run in progress goes back to when it is interrupted without a result (the owner destroyed, the
     * resource disposed): `idle` for new params, the status before a `reload()` for that run.
     */
    public interrupted: ResourceStatus = 'idle';
    /**
     * The params of the last run, `undefined` while the resource is `idle`.
     */
    public loaded: unknown;
    /**
     * The controller of the run in progress, `undefined` once it settled or was aborted: a run whose controller is no
     * longer this one is dropped.
     */
    public controller: AbortController | undefined;
    /**
     * Whether the effect of the resource runs: from its first run (once the owner is connected) until it is disposed;
     * `undefined` until its first run, `null` once `[Symbol.dispose]()` ended it for good, which no owner starts again.
     */
    public live: boolean | null | undefined;
    /**
     * Disposes the effect of the resource ahead of its owner, set by {@link resource} once the effect is created (on the
     * server, what the runtime gave: see `_ReactivityHost.resource`).
     */
    public dispose!: NoArgsVoidFunction;

    /**
     * Creates the node, without running anything.
     *
     * @param params - Gives the params to load.
     * @param loader - Loads the value.
     * @param options - The options of the resource.
     */
    constructor(params: () => unknown, loader: ResourceLoader<unknown, unknown>, options: ResourceOptions<unknown, unknown>) {
      super(undefined, VERSION);
      this.params = params;
      this.loader = loader;
      this.options = options;
      this.value = options.defaultValue;
      this.onCleanup = () => step(this);
    }
  };
}

/**
 * The node of a resource.
 */
type ResourceNode = InstanceType<ReturnType<typeof defineResourceClass>>;

/**
 * The prototype shared by every getter returned by {@link resource}: it extends `Function.prototype`, so that the getter
 * stays a function, and holds every method of the resources, created once instead of once per resource.
 * Created by a function called at once for esbuild (see `SIGNAL_PROTOTYPE`).
 */
export const RESOURCE_PROTOTYPE = /* @__PURE__ */ (() => Object.create(Function.prototype, {
  get: {
    /**
     * Reads the value of the resource.
     *
     * @returns The value.
     */
    value(): unknown {
      return this();
    }
  },
  toJSON: { value: toJson },
  status: {
    /**
     * Reads where the resource stands.
     *
     * @returns The status.
     */
    value(): ResourceStatus {
      const node: ResourceNode = this(NODE);
      node.get();
      READ_RESOURCES?.add(node);
      return node.status;
    }
  },
  error: {
    /**
     * Reads what the loader threw or rejected with.
     *
     * @returns The error, `undefined` unless the status is `error`.
     */
    value(): unknown {
      const node: ResourceNode = this(NODE);
      node.get();
      READ_RESOURCES?.add(node);
      return node.status === 'error' ? node.error : undefined;
    }
  },
  isLoading: {
    /**
     * Tells whether the loader runs.
     *
     * @returns `true` while the status is `loading` or `reloading`.
     */
    value(): boolean {
      const node: ResourceNode = this(NODE);
      node.get();
      return node.status === 'loading' || node.status === 'reloading';
    }
  },
  hasValue: {
    /**
     * Tells whether the resource holds a value other than `undefined`.
     *
     * @returns `true` when it does.
     */
    value(): boolean {
      return this() !== undefined;
    }
  },
  reload: {
    /**
     * Calls the loader again for the params loaded, the value kept meanwhile.
     *
     * @returns `true` when the loader runs.
     */
    value(): boolean {
      const node: ResourceNode = this(NODE);
      // Not started (its owner not connected: a clone would load), disposed, or without params
      if (!node.live || node.loaded === undefined) {
        return false;
      }

      // Untracked: the signals the loader reads are never dependencies of an effect calling `reload()`
      Signal.subtle.untrack(() => load(node, node.loaded, 'reloading'));
      return true;
    }
  },
  set: {
    /**
     * Sets the value, aborting the run in progress.
     *
     * @param value - The value.
     */
    value(value: unknown): void {
      const node: ResourceNode = this(NODE);
      const aborted = detach(node);
      node.status = 'local';
      node.value = value;
      node.filled = true;
      node.set(undefined);
      release(aborted);
    }
  },
  update: {
    /**
     * Sets the value derived from the current one, read untracked.
     *
     * @param updater - Receives the current value and gives the next one.
     */
    value(updater: (value: unknown) => unknown): void {
      const node: ResourceNode = this(NODE);
      this.set(updater(node.value));
    }
  },
  asReadonly: {
    /**
     * Gives the resource itself, which the type of the result shows without the methods writing it.
     *
     * N.B. Deliberate: no wrapper, as `asReadonly()` of a signal. Do not return a copy.
     *
     * @returns The resource.
     */
    value(): unknown {
      return this;
    }
  },
  [Symbol.dispose]: {
    /**
     * Disposes the effect of the resource, which aborts the run in progress, and tells who waits for a load that none will
     * come (see `until`).
     */
    value(): void {
      const node: ResourceNode = this(NODE);
      node.dispose();
      node.live = null;
      node.set(undefined);
    }
  }
}))();

/**
 * Creates a resource: an asynchronous value read as a signal. Its loader is called with the params `params` gives,
 * again whenever a signal `params` reads changes the params, the previous run aborted; `undefined` params load nothing
 * (`idle`).
 *
 * With an `owner` (a component or a directive, `this` in a field initializer) the resource runs through its `effect`:
 * it loads once the owner is connected, its inputs set, before `onInit`; it is aborted and disposed when the owner is
 * destroyed; removed with the DOM APIs (suspended) it keeps loading, and loads again at its resumption only if the
 * params changed; created again after the framework destroyed and inserted again its owner, it does not load again for
 * the params it resolved. With `null` it loads at once and lives until `[Symbol.dispose]()`, as an `effect()` does.
 *
 * On the server (a runtime giving `resource`, as `@xaendar/ssr`'s does) the resource of an owner is handed to the runtime
 * instead of an effect: the server starts it with its component, before `onInit`, waits for its first run before writing
 * the component, transfers its value under its `key` and disposes it at the end of the page; one whose owner is `null` stays
 * `idle` there, the effects of the server running nothing. In the browser the first params of a resource holding a
 * key, under {@link HYDRATION}, take the value the server wrote for that key while its owner hydrates the HTML of the
 * server (see {@link adopt}).
 *
 * The loader receives the params and an `AbortSignal` aborted when the run is no longer needed. During a `reload()`
 * the resource keeps its value, which the loader may read from it (untracked); for new params it holds the default one,
 * or the one of the params before with `keepValue`.
 * A run interrupted without a result (the owner destroyed, the resource disposed) gives the resource back the status
 * it had before. A result coming from a run aborted, superseded or disposed is dropped; a loader throwing or rejecting
 * sets the status `error`, the last value kept, retried by `reload()` or other params only.
 *
 * N.B. Deliberate, to save memory: the getter keeps the node in its closure and gives it to the methods of a prototype
 * shared by every resource when called with {@link NODE}, as {@link signal} does; the node holds the state, and one
 * function both runs the effect and cleans it up (see {@link step}). Do not give the getter properties of its own.
 *
 * @example
 * ```ts
 * readonly user = resource(
 *   () => this.userId(),
 *   ({ params, abortSignal }) => fetch(`/api/users/${encodeURIComponent(params)}`, { signal: abortSignal }).then(response => response.json()),
 *   { owner: this }
 * );
 * ```
 *
 * @template Value - The type of the value.
 * @template Params - The type of the params.
 * @param params - Gives the params to load, `undefined` for none. The signals it reads are the dependencies of the
 *   resource.
 * @param loader - Loads the value for params, untracked.
 * @param options - The owner, the default value, the equality of the params and the key of the transferred value.
 * @returns The resource.
 */
export function resource<Value, Params>(params: () => Params | undefined, loader: ResourceLoader<Params, Value>, options: ResourceOptions<Params, Value> & { readonly defaultValue: NoInfer<Value> }): Resource<Value>;
/**
 * Creates a resource whose value is `undefined` while it has none (see the first overload).
 *
 * @template Value - The type of the value.
 * @template Params - The type of the params.
 * @param params - Gives the params to load, `undefined` for none.
 * @param loader - Loads the value for params, untracked.
 * @param options - The owner and the equality of the params.
 * @returns The resource.
 */
export function resource<Value, Params>(params: () => Params | undefined, loader: ResourceLoader<Params, Value>, options: ResourceOptions<Params, Value>): Resource<Value | undefined>;
/**
 * Creates a resource (see the overloads).
 *
 * @template Value - The type of the value.
 * @template Params - The type of the params.
 * @param params - Gives the params to load.
 * @param loader - Loads the value for params.
 * @param options - The options of the resource.
 * @returns The resource.
 */
export function resource<Value, Params>(params: () => Params | undefined, loader: ResourceLoader<Params, Value>, options: ResourceOptions<Params, Value>): Resource<Value | undefined> {
  ResourceClass ??= defineResourceClass();
  const node = new ResourceClass(params, loader as ResourceLoader<unknown, unknown>, options as ResourceOptions<unknown, unknown>);
  const owner = options.owner;
  // On the server, where effects never run, the page starts the resources of a component and waits for them
  const serve = owner && getReactivityHost()?.resource;
  if (serve) {
    node.dispose = serve(node, owner);
  } else {
    node.dispose = (owner ?? STANDALONE).effect(node.onCleanup, node);
  }

  return Object.setPrototypeOf((key?: unknown) => key === undefined || key !== NODE ? read(node) : node, RESOURCE_PROTOTYPE);
}

/**
 * Reads the value of a resource, tracked.
 *
 * @param node - The node of the resource.
 * @returns The value.
 */
function read(node: ResourceNode): unknown {
  node.get();
  return node.value;
}

/**
 * Runs the effect of a resource, or cleans it up once disposed: the effect calls it while it computes, its `onCleanup`
 * outside any computation. A run the cleanup aborts gives the resource back the status it had without it (see
 * {@link ResourceNode.interrupted}), told to its readers: otherwise a resource disposed would stay `loading` for good,
 * and its owner created again would load the params of an interrupted `reload()` as new ones, the value lost.
 *
 * N.B. Deliberate, to save memory: one function is both the callback and the `onCleanup` of the effect, told apart by
 * the computation running (`currentComputed()`: the effect while it runs, none in its `onCleanup`, which it calls
 * untracked), instead of a closure for each. Do not split it.
 *
 * @param node - The node of the resource.
 */
function step(node: ResourceNode): void {
  const run = Signal.subtle.currentComputed();
  if (run) {
    const first = node.live === undefined;
    track(node);
    // Read directly: under the flag, as in `start`
    if (HYDRATION && first && node.loaded === undefined && node.options.owner && node.options.key !== undefined) {
      // Untracked: a component may hydrate in the run of another effect. Disposed meanwhile, it loads nothing
      getReactivityHost()?.adoptLater?.(node.options.owner, () => node.live && Signal.subtle.untrack(() => run.get()));
    }
  } else {
    node.live = false;
    const aborted = detach(node);
    if (aborted) {
      node.status = node.interrupted;
      if (node.status === 'idle') {
        // Loaded again by the next run, the value of other params `keepValue` kept left with them
        node.loaded = undefined;
        empty(node);
      }

      node.set(undefined);
      release(aborted);
    }
  }
}

/**
 * Runs the effect of a resource: reads its params, tracked, then loads them, untracked.
 *
 * @param node - The node of the resource.
 */
function track(node: ResourceNode): PromiseLike<void> | undefined {
  node.live = true;
  let params: unknown;
  try {
    params = node.params();
  } catch (error) {
    // Tracked so far: the effect runs again when what the params read changes. The params are unknown: `reload()` loads
    // nothing, and the params loaded before load again once they come back
    const aborted = detach(node);
    node.loaded = undefined;
    Signal.subtle.untrack(() => fail(node, error));
    release(aborted);
    return undefined;
  }

  return Signal.subtle.untrack(() => start(node, params));
}

/**
 * Loads new params, unless they are the ones loaded already (loading, resolved, in error or set: an error is retried by
 * `reload()` or other params, never by a signal `params` reads giving the same params, a resumption or a restart of the
 * owner): `undefined` makes the resource `idle`.
 *
 * A resource with a `key` takes for its first params the value the server rendered it with, if its owner is hydrating and
 * the page holds one (see {@link adopt}).
 *
 * @param node - The node of the resource.
 * @param params - The params.
 * @returns What settles once the run started settles, if any (see {@link load}).
 */
function start(node: ResourceNode, params: unknown): PromiseLike<void> | undefined {
  if (params === undefined) {
    // A value set while there are no params (`loaded` undefined) stays: no params changed
    if (node.status !== 'idle' && (node.status !== 'local' || node.loaded !== undefined)) {
      const aborted = detach(node);
      node.status = 'idle';
      empty(node);
      node.error = undefined;
      node.loaded = undefined;
      node.set(undefined);
      release(aborted);
    }

    return undefined;
  }

  const { loaded } = node;
  // The same params: a run of an owner created again or resumed, or other signals read by `params` giving the same
  // params. A run interrupted for new params, or params that threw, left `loaded` undefined: they load again
  if (loaded !== undefined && (node.options.equals ?? Object.is)(loaded, params)) {
    return undefined;
  }

  // Read directly: under the flag, so that an application not rendered on the server leaves the adoption out. Only the
  // first params: later ones are not the ones the server rendered with
  if (HYDRATION && loaded === undefined && node.options.owner && node.options.key !== undefined) {
    const adoptResource = getReactivityHost()?.adoptResource;
    if (adoptResource && adopt(node, params, adoptResource)) {
      return undefined;
    }
  }

  return load(node, params, node.options.keepValue ? 'reloading' : 'loading', true);
}

/**
 * Starts a resource from the value a server loaded for it, which the host gives (see `_ReactivityHost.adoptResource`). One
 * still to come makes the resource wait for it as it waits for its loader: superseded by new params, `reload()`, `set()` or
 * its disposal, and loading by itself when it does not come.
 *
 * @param node - The node of the resource, holding a `key` and an owner.
 * @param params - The params.
 * @param adoptResource - Gives the value.
 * @returns Whether the host gave a value, or waits for one.
 */
function adopt(node: ResourceNode, params: unknown, adoptResource: NonNullable<_ReactivityHost['adoptResource']>): boolean {
  let controller: AbortController | undefined;
  const { owner, key } = node.options!;
  const entry = adoptResource(owner!, () => keyOf(key!, params), arrived => {
    if (node.controller === controller) {
      node.controller = undefined;
      // Untracked: told by an event of the page, but the readers of the resource may run at once
      Signal.subtle.untrack(() => arrived ? take(node, params, arrived) : load(node, params, 'loading'));
    }
  });
  if (!entry) {
    return false;
  }

  if (entry === 'pending') {
    node.controller = controller = new AbortController();
    node.loaded = params;
    node.status = 'loading';
    node.interrupted = 'idle';
    node.set(undefined);
  } else {
    take(node, params, entry);
  }

  return true;
}

/**
 * Gives a resource what the server loaded for its params.
 *
 * @param node - The node of the resource.
 * @param params - The params.
 * @param entry - The value, and the message of the error when it ended in `error`.
 */
function take(node: ResourceNode, params: unknown, entry: _ResourceEntry): void {
  node.loaded = params;
  node.value = entry[0];
  if (entry.length > 1) {
    node.status = 'error';
    node.error = new Error(entry[1]);
    DEV_MODE && reportUnread(node);
  } else {
    node.status = 'resolved';
    node.filled = true;
  }

  node.set(undefined);
}

/**
 * Starts a resource on the server, as its first run in a browser does: reads its params and calls its loader, untracked.
 * One without params yet may be started again once what they read has changed, which nothing tells the server. Called by
 * `@xaendar/ssr` on the resources its runtime takes (see `_ReactivityHost.resource`); a module function, never a method of
 * the node, so that a browser bundle leaves it out.
 *
 * @param resource - The resource, as the runtime received it.
 * @returns A promise settling once the run settles, never rejecting; `true` when nothing is to wait for (a value given at
 *   once, a loader throwing); `false` when it did not start, its params `undefined` or throwing.
 */
export function _serveResource(resource: _ServerResource): PromiseLike<void> | boolean {
  const node = resource as unknown as ResourceNode;
  return Signal.subtle.untrack(() => track(node)) ?? node.loaded !== undefined;
}

/**
 * Gives the key of a resource a streamed page does not wait for: loading, declared with `stream`. Called by
 * `@xaendar/ssr` once it started the resource (see {@link _serveResource}).
 *
 * @param resource - The resource, as the runtime received it.
 * @returns The key, `undefined` for a resource the page waits for.
 */
export function _streamedKeyOf(resource: _ServerResource): string | undefined {
  const { options, status, loaded } = resource as unknown as ResourceNode;
  if (!options.stream || status !== 'loading') {
    return undefined;
  }

  const key = options.key === undefined ? undefined : keyOf(options.key, loaded);
  if (key === undefined) {
    console.warn('Xaendar: a resource declaring `stream` has no `key`: the page waits for it, since the browser could not start from its value');
  }

  return key;
}

/**
 * Gives a resource a template reads as the runtime of the server received it (see `_ReactivityHost.resource`).
 *
 * @param resource - The resource.
 * @returns The one the runtime received.
 */
export function _toServerResource(resource: ReadonlyResource<unknown>): _ServerResource {
  return (resource as unknown as (key: typeof NODE) => _ServerResource)(NODE);
}

/**
 * Gives what a resource writes into the transfer state of the page, a value set counting as resolved, as the browser
 * shows it alike. Called by `@xaendar/ssr` once the page is rendered (see {@link _serveResource}), which turns the error
 * into its text once it holds the key, so that a text throwing leaves the key out.
 *
 * @param resource - The resource, as the runtime received it.
 * @returns The key and the value, then the error for a resource in `error`; `undefined` for a resource without `key`, one
 *   whose `key` function gives `undefined` for its params, or not settled.
 * @throws What the `key` function throws.
 */
export function _transferResource(resource: _ServerResource): readonly [key: string, value: unknown] | readonly [key: string, value: unknown, error: unknown] | undefined {
  const node = resource as unknown as ResourceNode;
  const key = node.options.key;
  const { status, loaded } = node;
  if (key === undefined || loaded === undefined || status !== 'resolved' && status !== 'local' && status !== 'error') {
    return undefined;
  }

  const transferred = keyOf(key, loaded);
  if (transferred === undefined) {
    return undefined;
  }

  return status === 'error' ? [transferred, node.value, node.error] : [transferred, node.value];
}

/**
 * Gives the key of a resource in the transfer state for its params.
 *
 * @param key - The `key` option of the resource.
 * @param params - The params.
 * @returns The key, `undefined` when the function tells to transfer nothing for the params.
 */
function keyOf(key: string | ((params: never) => string | undefined), params: unknown): string | undefined {
  return typeof key === 'function' ? key(params as never) : key;
}

/**
 * Calls the loader, aborting the run in progress: `loading` resets the value to the default one, `reloading` keeps it, or
 * is a `loading` too while the resource holds no value loaded or set, the default one being no data to show meanwhile.
 *
 * @param node - The node of the resource.
 * @param params - The params to load.
 * @param status - `loading` for new params, `reloading` for the ones loaded, or for new ones with `keepValue`.
 * @param fresh - Whether the params are new ones: interrupted, the run leaves the resource `idle`. The loader is told of a
 *   `reload()` by it, never by the status, `loading` for a reload while no load succeeded.
 * @returns A promise settling once the run settles, never rejecting, for a loader giving a promise: the server waits for
 *   it (see {@link _serveResource}).
 */
function load(node: ResourceNode, params: unknown, status: 'loading' | 'reloading', fresh = status === 'loading'): PromiseLike<void> | undefined {
  const aborted = detach(node);
  if (status === 'loading') {
    empty(node);
  }

  if (fresh) {
    node.interrupted = 'idle';
  } else if (node.status !== 'reloading' && node.status !== 'loading') {
    // A reload of a run in progress goes back where that one would
    node.interrupted = node.status;
  }

  const controller = node.controller = new AbortController();
  node.loaded = params;
  node.status = node.filled ? status : 'loading';
  release(aborted);
  // An abort listener of the run superseded wrote the resource meanwhile (`set()`, `reload()`, disposed): it wins
  if (node.controller !== controller) {
    return undefined;
  }

  let result: unknown;
  try {
    result = node.loader({ params, abortSignal: controller.signal, reloading: !fresh });
  } catch (error) {
    settle(node, controller, 'error', error);
    return undefined;
  }

  if (typeof (result as PromiseLike<unknown> | null)?.then !== 'function') {
    // A value at once: one change only, its readers never told of a loading
    settle(node, controller, 'resolved', result);
    return undefined;
  }

  node.set(undefined);
  const run = (result as PromiseLike<unknown>).then(value => settle(node, controller, 'resolved', value), error => settle(node, controller, 'error', error));
  // Waited for by `whenStable` in the tests
  trackResourceRun(run, controller.signal);
  return run;
}

/**
 * Ends a run with its value or its error, unless it is no longer the run of the resource (aborted, superseded,
 * disposed).
 *
 * @param node - The node of the resource.
 * @param controller - The controller of the run.
 * @param status - `resolved` or `error`.
 * @param result - The value, or the error.
 */
function settle(node: ResourceNode, controller: AbortController, status: 'resolved' | 'error', result: unknown): void {
  if (node.controller !== controller) {
    return;
  }

  node.controller = undefined;
  if (status === 'error') {
    if (node.interrupted === 'idle') {
      // New params: the value `keepValue` kept is of other ones, and would pass for theirs
      empty(node);
    }

    fail(node, result);
  } else {
    node.status = 'resolved';
    node.value = result;
    node.filled = true;
    node.error = undefined;
    node.set(undefined);
  }
}

/**
 * Gives a resource its default value back, as one that loaded nothing.
 *
 * @param node - The node of the resource.
 */
function empty(node: ResourceNode): void {
  node.value = node.options.defaultValue;
  node.filled = false;
}

/**
 * Sets the status of a resource to `error`, its value kept.
 *
 * @param node - The node of the resource.
 * @param error - What was thrown.
 */
function fail(node: ResourceNode, error: unknown): void {
  node.status = 'error';
  node.error = error;
  DEV_MODE && reportUnread(node);
  node.set(undefined);
}

/**
 * Writes on the console, in development, the error of a resource whose status and error nobody reads: read through its value
 * alone, a loader with a mistake shows nothing on the page and nothing else tells it. In a task, once the effects told of
 * the failure ran; not for a resource loading again, or disposed, by then.
 *
 * N.B. Deliberate: `isLoading()` and `hasValue()` are no reading of the failure, which looks like an empty value through them.
 * Nothing for a resource the server runs: the browser, which takes its error or loads it again, tells it.
 *
 * @param node - The node of the resource, in error.
 */
function reportUnread(node: ResourceNode): void {
  const { error } = node;
  if (node.options.owner && getReactivityHost()?.resource) {
    return;
  }

  setTimeout(() => {
    if (node.live && node.status === 'error' && node.error === error && !READ_RESOURCES!.has(node)) {
      console.error('Xaendar: a resource failed, and nothing reads its error() nor its status():', error);
    }
  });
}

/**
 * Takes the run in progress away from a resource, so that what it gives is dropped: aborted by {@link release} once the
 * resource holds its next state.
 *
 * @param node - The node of the resource.
 * @returns The controller of the run taken away, if any.
 */
function detach(node: ResourceNode): AbortController | undefined {
  const { controller } = node;
  node.controller = undefined;
  return controller;
}

/**
 * Aborts a run {@link detach} took away, once the resource holds its next state, untracked: the `abort` listeners of the
 * loader run at once, so they find a resource in a state of its own and what they write in it wins (`set()`, `reload()`,
 * disposed), and the signals they read are not dependencies of the computation running (an effect calling `set()`, the
 * effect of the resource).
 *
 * @param controller - The controller of the run taken away, if any.
 */
function release(controller: AbortController | undefined): void {
  if (controller) {
    Signal.subtle.untrack(() => controller.abort());
  }
}
