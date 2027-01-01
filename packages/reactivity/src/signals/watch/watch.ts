import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';
import { effect } from '../effect/effect';
import type { WatchCallback } from '../types/watch-callback.type';
import type { WatchOptions } from '../types/watch-options.type';
import type { WatchedValues } from '../types/watched-values.type';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { rethrowLater } from '../../utils/rethrow-later/rethrow-later.util';
import { untracked } from '../untracked';

/**
 * Calls a function with the new and the previous value whenever what a source reads changes. Only the source is tracked:
 * the callback reads any other signal without depending on it, which an `effect()` would.
 *
 * It runs as an effect: in a microtask, once however many changes came before it, and not when the value is back to the
 * previous one meanwhile. A callback writing the source is not called for its own write: the value it leaves is the
 * previous one of the next call.
 *
 * An error of a cleanup is reported in a microtask, the other cleanups and the callback called all the same; one of the
 * callback, or of the source read again after it, leaves the watch following its source, but for the first call of
 * `immediate`: `watch` throws it, its cleanups called.
 *
 * @example
 * ```ts
 * watch(() => this.productId(), (id, previous) => track('product', { id, previous, page: this.page() }), { owner: this });
 * ```
 *
 * @template Value - The type of the value.
 * @template Immediate - Whether the callback runs with the first value too.
 * @param source - The signal, or a function reading signals.
 * @param callback - Receives the value, the previous one and `onCleanup`, untracked.
 * @param options - The owner, `immediate` and the equality of the values.
 * @returns What stops the watch, calling the last cleanup.
 */
export function watch<Value, Immediate extends boolean = false>(source: NoArgsFunction<Value>, callback: WatchCallback<Value, Immediate extends true ? Value | undefined : Value>, options: WatchOptions<Value, Immediate>): () => void;
/**
 * Watches several sources together, whose values the callback receives in an array (see the first overload).
 *
 * @template Sources - The type of the sources.
 * @template Immediate - Whether the callback runs with the first values too.
 * @param sources - The signals, or the functions reading signals.
 * @param callback - Receives the values, the previous ones and `onCleanup`, untracked.
 * @param options - The owner, `immediate` and the equality of the values.
 * @returns What stops the watch, calling the last cleanup.
 */
export function watch<const Sources extends readonly NoArgsFunction<unknown>[], Immediate extends boolean = false>(sources: Sources, callback: WatchCallback<WatchedValues<Sources>, Immediate extends true ? WatchedValues<Sources> | undefined : WatchedValues<Sources>>, options: WatchOptions<WatchedValues<Sources>, Immediate>): () => void;
/**
 * Watches one source or several (see the overloads).
 *
 * @param source - The source, or the sources.
 * @param callback - Receives the value, the previous one and `onCleanup`.
 * @param options - The options.
 * @returns What stops the watch.
 */
export function watch(source: NoArgsFunction<unknown> | readonly NoArgsFunction<unknown>[], callback: WatchCallback<any>, options: WatchOptions<any>): () => void {
  const read = typeof source === 'function' ? source : () => source.map(item => item());
  const equals = options.equals ?? (typeof source === 'function' ? Object.is : sameValues);
  let started = false;
  let previous: unknown;
  let cleanups: NoArgsVoidFunction[] = [];

  const clean = (): NoArgsVoidFunction[] => {
    const last = cleanups;
    cleanups = [];
    for (let i = 0; i < last.length; i++) {
      // One throwing keeps neither the next ones nor the callback from running
      try {
        last[i]();
      } catch (error) {
        rethrowLater(error);
      }
    }

    return cleanups;
  };
  // An owner inserted again after its destruction starts anew
  const reset = (): void => {
    started = false;
    previous = undefined;
    clean();
  };
  const run = (): void => {
    const first = !started;
    try {
      const value = read();
      const called = untracked(() => {
        if (started ? equals(previous, value) : !options.immediate) {
          // The first value only starts the watch
          previous = started ? previous : value;
          started = true;
          return false;
        }

        const old = previous;
        started = true;
        previous = value;
        const current = clean();
        // Stopped by a cleanup
        if (!started) {
          return false;
        }

        // Given once the run is over, by a callback that awaited: called at once
        callback(value, old, cleanup => current === cleanups ? current.push(cleanup) : cleanup());
        return true;
      });
      // The value the callback left, when it wrote the source: compared with the one it was called with, the same one set
      // again would be no change. Tracked, as the source may read other signals now. A watch its callback stopped has none
      if (called && started) {
        previous = read();
      }
    } catch (error) {
      // The effect is torn down by an error of its first run, nothing given to stop it with
      if (first) {
        untracked(reset);
      }

      throw error;
    }
  };
  // The callback, for the messages of development showing the source of an effect (see `effectSource`)
  const hooks = DEV_MODE ? { onCleanup: reset, callback } : { onCleanup: reset };
  return options.owner ? options.owner.effect(run, hooks) : effect(run, hooks);
}

/**
 * Tells whether two arrays hold the same values, by `Object.is`.
 *
 * @param previous - The previous values.
 * @param values - The values, as many.
 * @returns `true` when they do.
 */
function sameValues(previous: readonly unknown[], values: readonly unknown[]): boolean {
  return values.every((value, index) => Object.is(previous[index], value));
}
