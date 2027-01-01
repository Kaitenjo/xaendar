import type { NoArgsVoidFunction } from '@xaendar/types';
import { createEffect, trackCreation } from '../../models/effect/effect';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { getReactivityHost } from '../../utils/reactivity-host/reactivity-host.util';
import type { EffectOptions } from '../types/effect-options.type';

/**
 * Runs a side-effectful function and automatically re-runs it whenever any
 * Signal read during its execution changes.
 *
 * Internally, the function runs in an `Effect`: a `Computed` node (for dependency
 * tracking) observed by a `Watcher` of its own (for push notifications). When any
 * tracked dependency changes, the `Watcher` queues itself in the queue shared by
 * every effect, which re-evaluates the queued effects in a single microtask:
 * multiple synchronous signal updates are batched into a single re-run, which
 * re-registers the new set of dependencies.
 *
 * The returned disposer function stops the effect: it unwatches the internal
 * `Computed` from the `Watcher`, severing all dependency subscriptions so
 * the callback is never called again and the graph nodes can be
 * garbage-collected.
 *
 * It has no owner: who calls it keeps the disposer, and calls it when the signals need no longer be observed. In a
 * component or a directive use `this.effect()`, which the destruction disposes of.
 *
 * @example
 * ```ts
 * const count = signal(0);
 *
 * const stop = effect(() => {
 *   console.log('count is', count());
 * });
 * // logs: "count is 0"
 *
 * count.set(1);
 * count.set(2);
 * await Promise.resolve();
 * // logs: "count is 2", the two writes giving one run, in a microtask
 *
 * stop();       // no more logs, the one of a run still queued included
 * count.set(3); // silent
 * ```
 *
 * An exception thrown by `fn` on the initial execution escapes `effect`, and
 * the effect is torn down since no disposer could be returned. One thrown by a
 * re-run escapes the microtask (reaching the global error handler), the other
 * effects running in another one, and the effect keeps re-running when its
 * dependencies change.
 *
 * Creating an effect in the run of another one adds one at each run, which nothing stops: in development a warning tells it.
 * In a component or a directive call its own `effect`, which its destruction stops.
 *
 * While a host creates the effects (see `_ReactivityHost`), as the runtime of the components of `@xaendar/core` does, the
 * effect is the one it creates: on the server none, in a component or in a module, so that `fn` never runs, the disposer
 * does nothing, and nothing watches the signals of a request once its page is written.
 *
 * @param fn - The side-effectful function to run. Any Signal read inside it
 *   is tracked as a dependency.
 * @param options - The hooks called around each run and on disposal.
 * @returns A disposer function that, when called, permanently stops the effect.
 * @throws The exception thrown by `fn` on the initial execution.
 */
export function effect(fn: NoArgsVoidFunction, options?: EffectOptions): () => void {
  const disposer = (getReactivityHost()?.effect ?? createEffect)(fn, options);
  DEV_MODE && trackCreation(disposer, undefined);
  return typeof disposer === 'function' ? disposer : () => disposer.dispose();
}
