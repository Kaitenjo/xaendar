/* eslint-disable @typescript-eslint/no-explicit-any */
import { addToSmallSet, deleteFromSmallSet, emptySmallSet, smallSetHas, smallSetSize, smallSetToArray, type SmallSet } from '@xaendar/common';
import { DIRTY } from '../../costants/computed-flags.constant';
import type { SignalOptions } from '../../types/signal-options.type';
import type { StateOptions } from '../../types/state-options.type';
import { DEV_CODE, isDevMode } from '../../utils/dev-mode/dev-mode';
import { forEachSettled } from '../../utils/for-each-settled/for-each-settled';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { PRIVATE, assertPrivateContext } from '../../utils/private-symbol/private-symbol';
import { UNWATCHED, WATCHED } from '../../utils/watched-symbols/watched-symbols';
import { Computed } from '../computed/computed';
import { Watcher } from '../watcher/watcher';

export class State<T = any> {
  /**
   * The current value of the signal.
   *
   * Initialised to `initialValue` in the constructor and updated by `set`
   * whenever the new value is not equal to the current one according to
   * `equals`.
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.State internal slots'
   */
  #value: T;
  /**
   * What the Signal was given when created besides its value, `undefined` when it was given nothing:
   *
   * - `equals` — the equality function used to determine whether a new value is meaningfully different from the current
   *   one, called as `equals.call(signal, oldValue, newValue)`. If it returns `true` the signal is considered unchanged
   *   and no propagation occurs. `Object.is` is used when it is not given.
   * - `watched` — invoked (with `frozen = true`) the first time this Signal gains a sink — i.e. when it transitions from
   *   un-observed to observed by at least one `Watcher` (directly or transitively).
   * - `unwatched` — invoked (with `frozen = true`) when this Signal loses its last sink — i.e. when it transitions from
   *   observed back to un-observed.
   *
   * N.B. Deliberate, to save memory: one field instead of three, since almost no Signal is given any of them. Do not
   * give them a field each.
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.State internal slots'
   * @see Algorithm — 'Set Signal value'
   * @see Method — `Signal.subtle.Watcher.prototype.watch`
   * @see Method — `Signal.subtle.Watcher.prototype.unwatch`
   */
  #options: SignalOptions<T> | undefined;
  /**
   * The set of watched signals that directly depend on this one.
   *
   * Populated only when this Signal is reachable from at least one active
   * `Watcher` — un-watched Signals have an empty sinks set, which allows
   * them to be garbage-collected independently from the rest of the graph.
   *
   * Should contain both `Computed` and `Watcher` instances, as both can be
   * direct dependents of a `State`.
   *
   * A `SmallSet` (the item alone, an array while it holds few items), since almost every Signal has one or two of them.
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.State internal slots'
   * @see Method — `Signal.State.prototype.get` (NOTE on sinks)
   */
  #sinks: SmallSet<Computed<unknown> | Watcher>;
  /**
   * The value of `GLOBAL_STATE.version` at the last change of value.
   *
   * @internalSlot
   */
  #changedAt: number;
  /**
   * Returns a snapshot of the current sinks set for introspection.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns An array of `Computed` and `Watcher` instances that depend on this Signal.
   * @internal
   */
  public getSinks(symbol: symbol): (Computed<unknown> | Watcher)[] {
    assertPrivateContext(symbol);
    return smallSetToArray(this.#sinks);
  }
  /**
   * Tells whether the sinks set holds any Signal or Watcher, without copying it as {@link getSinks} does.
   *
   * N.B. Deliberate: it reads the size of the set instead of building an array only to test its length, as
   * `hasSources` does. Do not go back to `getSinks(symbol).length`.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns `true` if at least one sink is in the set.
   * @internal
   */
  public hasSinks(symbol: symbol): boolean {
    assertPrivateContext(symbol);
    return smallSetSize(this.#sinks) !== 0;
  }

  /**
   * Tells whether the value changed after a version of the State values, for a `Computed` that nothing watched meanwhile.
   *
   * @param version - The value of `GLOBAL_STATE.version` to compare with.
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns `true` if it did.
   * @internal
   */
  public changedSince(version: number, symbol: symbol): boolean {
    assertPrivateContext(symbol);
    return this.#changedAt > version;
  }

  /**
   * Creates a new `State` signal.
   *
   * @param initialValue - The initial value of the signal.
   * @param options - Optional configuration:
   *   - `equals` — custom equality function; defaults to `Object.is`.
   *   - `watched`, or `Signal.subtle.watched` — called when the signal gains its first sink.
   *   - `unwatched`, or `Signal.subtle.unwatched` — called when the signal loses its last sink.
   *
   * @see Signal algorithms — 'Constructor: Signal.State(initialValue, options)'
   */
  constructor(initialValue: T, options?: StateOptions<T>) {
    this.#value = initialValue;
    // Copied, as the proposal reads them once: the object given may change, or be shared by other Signals
    const equals = options?.equals;
    const watched = options?.[WATCHED] ?? options?.watched;
    const unwatched = options?.[UNWATCHED] ?? options?.unwatched;
    this.#options = equals || watched || unwatched ? { equals, watched, unwatched } : undefined;
    this.#sinks = emptySmallSet();
    this.#changedAt = 0;
  }

  /**
   * Returns the current value of the signal, registering this Signal as a
   * source of the innermost `Computed` currently being evaluated (if any).
   *
   * @throws If `frozen` is `true` — reads are forbidden while a protected
   * callback (`notify`, `watched`, `unwatched`) is executing.
   *
   * @see Signal algorithms — 'Method: Signal.State.prototype.get()'
   */
  public get(): T {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot get value while signals are frozen');
    }

    /*
      If there is a currently computing `Computed`, register this `State` as a
      source of that `Computed`. 
      This is how the dependency graph is built.

      THis is done every time a `State` is read to guarantee always up-to-date 
      tracking of dependencies, even if they change between computations
    */
    GLOBAL_STATE.computing?.addSource(this, PRIVATE)

    return this.#value;
  }

  /**
   * Updates the signal's value and propagates changes to all dependent
   * sinks.
   *
   * If `equals(currentValue, newValue)` returns `true` the call is a no-op
   * and no propagation occurs. Otherwise `#value` is updated, all direct
   * `Computed` sinks are marked `~dirty~`, indirect ones `~checked~`, and
   * each reachable `Watcher` has its `notify` callback invoked synchronously
   * (with `frozen = true`).
   *
   * @param newValue - The new value to set.
   * @throws If `frozen` is `true` — writes are forbidden while a protected
   * callback is executing.
   *
   * @see Signal algorithms — 'Method: Signal.State.prototype.set(newValue)'
   * @see Algorithm — 'Set Signal value'
   */
  public set(newValue: T): void {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot set value while signals are frozen');
    }

    const equals = this.#options?.equals;
    if (!(equals ? equals.call(this as unknown as Signal.State<T>, this.#value, newValue) : Object.is(this.#value, newValue))) {
      this.#value = newValue;
      this.#changedAt = ++GLOBAL_STATE.version;
      // A Watcher whose notify throws does not keep the next sinks from being told: its exception is thrown afterwards
      forEachSettled(this.#sinks, markSinkDirty, undefined);
    }
  }

  /**
   * Registers a new sink (a `Computed` or `Watcher` that depends on this
   * Signal) in the internal sinks set.
   *
   * Called by `Watcher.prototype.watch` when building the live dependency
   * chain, and by `Computed` when propagating sink registration up through
   * its sources.
   *
   * @param sink - The dependent node to register.
   * @param symbol - The private symbol for validation.
   * @internal
   */
  public addSink(sink: Computed | Watcher, symbol: symbol): void {
    assertPrivateContext(symbol);
    const empty = smallSetSize(this.#sinks) === 0;
    this.#sinks = addToSmallSet(this.#sinks, sink);

    const watched = this.#options?.watched;
    if (empty && watched) {
      GLOBAL_STATE.frozen = true;
      try {
        watched.call(this as unknown as Signal.State<T>);
      } catch (error) {
        // This log is not present in the TC39 spec, could be removed in next versions
        if (DEV_CODE && isDevMode()) {
          console.error('Error thrown while running a State Signal watched callback:', error);
        }
        throw error;
      } finally {
        GLOBAL_STATE.frozen = false;
      }
    }
  }

  /**
   * Removes a sink from the internal sinks set.
   *
   * Called by `Watcher.prototype.unwatch` when tearing down the live
   * dependency chain. If the sinks set becomes empty after removal, the
   * caller is responsible for propagating the removal up through this
   * Signal's sources. A node that is not a sink changes nothing: `unwatched` runs once.
   *
   * @param sink - The dependent node to remove.
   * @param symbol - The private symbol for validation.
   * @internal
   */
  public removeSink(sink: Computed | Watcher, symbol: symbol): void {
    assertPrivateContext(symbol);
    if (!smallSetHas(this.#sinks, sink)) {
      return;
    }

    this.#sinks = deleteFromSmallSet(this.#sinks, sink);

    const unwatched = this.#options?.unwatched;
    if (!smallSetSize(this.#sinks) && unwatched) {
      GLOBAL_STATE.frozen = true;
      try {
        unwatched.call(this as unknown as Signal.State<T>);
      } catch (error) {
        // This log is not present in the TC39 spec, could be removed in next versions
        if (DEV_CODE && isDevMode()) {
          console.error('Error thrown while running a State Signal unwatched callback:', error);
        }
        throw error;
      } finally {
        GLOBAL_STATE.frozen = false;
      }
    }
  }
}

/**
 * Tells a sink of a State that its value changed: a `Computed` becomes `~dirty~`, a `Watcher` is notified.
 *
 * @param sink - The sink.
 */
function markSinkDirty(sink: Computed<unknown> | Watcher): void {
  sink instanceof Computed ? sink.setState(DIRTY, PRIVATE) : sink.notify(PRIVATE);
}
