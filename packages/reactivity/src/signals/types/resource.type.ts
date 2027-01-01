import type { Uncalled } from '../../types/uncalled.type';
import type { EffectOwner } from './effect-owner.type';

/**
 * Where a {@link Resource} stands:
 * - `idle`: its params are `undefined`, so nothing is loaded and its value is the default one;
 * - `loading`: the loader runs for new params, or again for the same ones while none of its runs has succeeded, its value
 *   the default one meanwhile;
 * - `reloading`: the loader runs again for the same params (`reload()`), or for new ones with `keepValue`, its value the
 *   one loaded or set before meanwhile;
 * - `resolved`: the loader gave its value;
 * - `error`: the loader threw or rejected, its value the last one it gave for these params (or the default one), the error
 *   in `error()`;
 * - `local`: the value was set by `set()` or `update()`.
 */
export type ResourceStatus = 'idle' | 'loading' | 'reloading' | 'resolved' | 'error' | 'local';

/**
 * What the loader of a {@link Resource} receives at each run. It holds no value of the resource, whose type comes from
 * what the loader gives: during a `reload()` the resource keeps its value, which the loader may read from it
 * (untracked); for new params it holds the default one, or the one of the params before with `keepValue`.
 *
 * @template Params - The type of the params.
 */
export type ResourceLoaderContext<Params> = {
  /**
   * The params the run loads, never `undefined`.
   */
  readonly params: Params;
  /**
   * Aborted when the run is no longer needed: new params, `reload()`, `set()`, or the resource disposed (its owner
   * destroyed). Give it to `fetch` and to whatever the loader waits for.
   */
  readonly abortSignal: AbortSignal;
  /**
   * Whether `reload()` asked for the run, which wants the data anew: a loader reading a cache goes past it. `false` for
   * new params, with `keepValue` too, whose status is `reloading` as well.
   */
  readonly reloading: boolean;
};

/**
 * Loads the value of a {@link Resource}: called again whenever its params change, untracked, so that the signals it
 * reads are not dependencies of the resource. It gives the value, or a promise of it.
 *
 * @template Params - The type of the params.
 * @template Value - The type of the value.
 */
export type ResourceLoader<Params, Value> = (context: ResourceLoaderContext<Params>) => Value | PromiseLike<Value>;

/**
 * The options of {@link resource}.
 *
 * @template Params - The type of the params.
 * @template Value - The type of the value.
 */
export type ResourceOptions<Params, Value> = {
  /**
   * The component or the directive the resource belongs to (`this` in a field initializer): it loads once the owner is
   * connected, its inputs set, before `onInit`, and is aborted and disposed when the owner is destroyed. `null` is for a
   * resource living as long as the application (the one of a store module): it loads at once and lives until it is
   * disposed (`[Symbol.dispose]()`), so that in a component it would outlive it.
   */
  readonly owner: EffectOwner | null;
  /**
   * The value of the resource while it has none: `idle`, `loading`, or `error` before any value. Defaults to `undefined`.
   * The type of the value comes from the loader, never from it: `[]` is not a `never[]`.
   */
  readonly defaultValue?: NoInfer<Value>;
  /**
   * Whether the resource keeps its value while new params load, its status `reloading` instead of `loading`, `false` by
   * default: the results of a search, or the page of a list, stay until the next ones take their place. Only a value
   * loaded or set is kept, and only until the load ends: new params which fail go back to the `defaultValue`, and so do
   * `undefined` ones. What is shown meanwhile belongs to other params: not for a page about one thing (a user, an order),
   * which would show one under the name of another.
   */
  readonly keepValue?: boolean;
  /**
   * Tells whether new params are the ones loaded already, so that the loader is not called again for them. Defaults to
   * `Object.is`.
   */
  readonly equals?: (a: Params, b: Params) => boolean;
  /**
   * Names the value in the transfer state of a page rendered on the server: a string, or a function of the params when
   * they vary (`` id => `user:${id}` ``). The server, which waits for the resources of a component before writing it, writes
   * the value it rendered with (or the message of its error) under this key, and the browser starts the resource from it
   * for its first params while the component hydrates, without calling its loader; a component created in the browser loads
   * its own. Without a key the browser loads again what the server loaded. It names the params too: the browser does not
   * compare them, and a key two resources of the page give with other values is not transferred (a warning tells it).
   * A function giving `undefined` transfers nothing for those params: the server reads it once they are loaded, so it
   * may leave out what the load told not to share (a response to a request authenticated by cookies), and the browser
   * loads them again.
   */
  readonly key?: string | ((params: Params) => string | undefined);
  /**
   * Whether a page `renderToStream` of `@xaendar/ssr` renders is sent without waiting for the resource, `false` by
   * default: the component is written while it loads, each `@await` listing it showing its `@loading`, and the content of
   * the `@await` follows once it is loaded, in the same response. Read it in an `@await` only: what reads it elsewhere is
   * written with the value of a resource loading, until the component hydrates. It needs a `key`, without which the server
   * waits for it, as any other rendering does (`renderPage`, `renderToString`).
   */
  readonly stream?: boolean;
};

/**
 * A {@link Resource} that can only be read, as `asReadonly()` gives it.
 *
 * @template Value - The type of the value, `undefined` included without a default value.
 */
export interface ReadonlyResource<Value> extends Uncalled {
  /**
   * Reads the value of the resource: the one its loader gave, the one set, or the default one.
   *
   * @returns The value.
   */
  (): Value;
  /**
   * Reads the value of the resource, as calling it does.
   *
   * @returns The value.
   */
  get(): Value;
  /**
   * Reads where the resource stands.
   *
   * @returns The status.
   */
  status(): ResourceStatus;
  /**
   * Reads what the loader threw or rejected with, while the status is `error`.
   *
   * @returns The error, `undefined` in any other status.
   */
  error(): unknown;
  /**
   * Tells whether the loader runs: the status is `loading` or `reloading`.
   *
   * @returns `true` while it runs.
   */
  isLoading(): boolean;
  /**
   * Tells whether the resource holds a value other than `undefined`.
   *
   * N.B. The `{ hasValue(): true }` of the types is deliberate: without it a resource whose value cannot be `undefined` (one
   * with a `defaultValue`) or is `any` would be the narrowed type already, and `never` where this gives `false`.
   *
   * @returns `true` when it does, narrowing the value.
   */
  hasValue(): this is ReadonlyResource<Exclude<Value, undefined>> & { hasValue(): true };
}

/**
 * An asynchronous value read as a signal: a loader called again whenever its params change, the previous run aborted
 * (see {@link resource}).
 *
 * @template Value - The type of the value, `undefined` included without a default value.
 */
export interface Resource<Value> extends ReadonlyResource<Value> {
  /**
   * Narrows the value, as for {@link ReadonlyResource.hasValue}.
   *
   * @returns `true` when the resource holds a value other than `undefined`.
   */
  hasValue(): this is Resource<Exclude<Value, undefined>> & { hasValue(): true };
  /**
   * Calls the loader again for the params loaded, the value kept meanwhile (`reloading`), the run in progress aborted.
   *
   * @returns `true` when the loader runs; `false` for a resource `idle`, not started (its owner not connected yet),
   *   disposed, or whose params threw. It is how an error is retried: the same params never load again by themselves.
   */
  reload(): boolean;
  /**
   * Sets the value, as an optimistic update does: the status becomes `local` and the run in progress is aborted.
   *
   * @param value - The value.
   */
  set(value: Value): void;
  /**
   * Sets the value derived from the current one, read untracked, as {@link set} does.
   *
   * @param updater - Receives the current value and gives the next one.
   */
  update(updater: (value: Value) => Value): void;
  /**
   * Gives the resource typed without its methods writing it. It returns the resource itself, not a copy: the protection
   * is the one of the type-check.
   *
   * @returns The same resource, as a {@link ReadonlyResource}.
   */
  asReadonly(): ReadonlyResource<Value>;
  /**
   * Disposes the resource ahead of its owner: the run in progress is aborted, the status going back to the one before
   * it, and nothing is loaded again.
   */
  [Symbol.dispose](): void;
}
