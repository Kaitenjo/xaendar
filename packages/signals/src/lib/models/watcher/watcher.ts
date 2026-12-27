import { addToSmallSet, deleteFromSmallSet, emptySmallSet, forEachInSmallSet, SmallSet, smallSetHas, smallSetSize, smallSetToArray } from '@xaendar/common';
import { NoArgsVoidFunction } from '@xaendar/types';
import { CHECKED, DIRTY } from '../../costants/computed-flags.constant';
import { WatcherState } from '../../types/watcher-state.type';
import { DEV_CODE, isDevMode } from '../../utils/dev-mode/dev-mode';
import { GLOBAL_STATE } from '../../utils/globals/globals';
import { assertPrivateContext, PRIVATE } from '../../utils/private-symbol/private-symbol';
import { Computed } from '../computed/computed';
import { State } from '../state/state';

/**
 * A `Watcher` observes a set of Signals and fires a `notify` callback
 * synchronously when any of their (recursive) dependencies change.
 *
 * It is the low-level primitive on top of which frameworks implement
 * effects and scheduling. It does not hold a value and has no generic
 * type parameter.
 *
 * @see Signal algorithms — 'The `Signal.subtle.Watcher` class'
 */
export class Watcher {
  /**
   * The current state of the Watcher.
   *
   * - `~waiting~`  — newly created, or `notify` has already been called since
   *                  the last `watch` call. Not actively observing changes.
   * - `~watching~` — actively watching; no dependency has changed yet.
   * - `~pending~`  — a dependency has changed but `notify` has not yet run.
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.subtle.Watcher State machine'
   */
  #state: WatcherState;
  /**
   * The ordered set of Signals this Watcher is currently watching.
   * May contain both `State` and `Computed` instances.
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.subtle.Watcher internal slots'
   */
  #signals: SmallSet<State<unknown> | Computed<unknown>>;
  /**
   * Returns a snapshot of the current watched signals set for introspection.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns An array of `State` and `Computed` instances that this Watcher is watching.
   * @internal
   */
  public getSources(symbol: symbol): (State<unknown> | Computed<unknown>)[] {
    assertPrivateContext(symbol);
    return smallSetToArray(this.#signals);
  }
  /**
   * Tells whether the Watcher watches any Signal, without copying it as {@link getSources} does.
   *
   * N.B. Deliberate: `Signal.subtle.hasSources` runs for every binding of a template, to drop the ones reading no
   * Signal, so it reads the size of the set instead of building an array only to test its length. Do not go back to
   * `getSources(symbol).length`.
   *
   * @param symbol - Private access symbol; rejects calls from outside the library.
   * @returns `true` if at least one Signal is in the set.
   * @internal
   */
  public hasSources(symbol: symbol): boolean {
    assertPrivateContext(symbol);
    return smallSetSize(this.#signals) !== 0;
  }
  /**
   * The callback invoked synchronously when a watched Signal (or one of its
   * recursive dependencies) changes for the first time since the last
   * `watch` call.
   *
   * Receives the Watcher itself as `this`. No Signals may be read or written
   * during its execution (`frozen` is `true` for its entire duration).
   *
   * @internalSlot
   * @see Signal algorithms — 'Signal.subtle.Watcher internal slots'
   */
  #notifyCallback: NoArgsVoidFunction;

  /**
   * Creates a new Watcher.
   *
   * The Watcher starts in the `~waiting~` state with an empty signals set.
   *
   * @param notifyCallback - Called synchronously (with `frozen = true`) the
   * first time a watched dependency changes after each `watch` call. No
   * Signals may be read or written inside this callback.
   *
   * @see Signal algorithms — 'Constructor: new Signal.subtle.Watcher(callback)'
   */
  constructor(notifyCallback: NoArgsVoidFunction) {
    this.#state = 'waiting';
    this.#signals = emptySmallSet();
    this.#notifyCallback = notifyCallback;
  }

  /**
   * Returns the subset of watched Signals that are `Computed` instances
   * currently in a `~dirty~` or `~checked~` state, meaning they may have a
   * stale value that has not yet been re-evaluated.
   *
   * Typically called inside the microtask scheduled by the `notify` callback
   * to know which Signals need to be pulled.
   *
   * @returns An array of `Computed` signals that are dirty or checked.
   *
   * @see Signal algorithms — 'Method: Signal.subtle.Watcher.prototype.getPending()'
   */
  public getPending(): Computed<unknown>[] {
    const filteredSignals = new Array<Computed<unknown>>();
    forEachInSmallSet(this.#signals, collectPending, filteredSignals);
    return filteredSignals;
  }

  /**
   * Adds the given Signals to the watched set and transitions the Watcher to
   * the `~watching~` state.
   *
   * For each newly-watched Signal, the Watcher is registered as a sink and —
   * if it is the first sink — the sink registration is propagated recursively
   * up through the Signal's sources, building the live dependency chain.
   *
   * The `watched` callback of each Signal (if any) is called with
   * `frozen = true`.
   *
   * Called without Signals, it only re-arms the Watcher after a notification, so that the next change notifies it again;
   * a Signal it watches already is passed over the same way.
   *
   * @param signals - The `State` and `Computed` signals to start watching, none to only re-arm the Watcher.
   * @throws If `frozen` is `true` at the time of the call.
   *
   * @see Signal algorithms — 'Method: Signal.subtle.Watcher.prototype.watch(...signals)'
   */
  public watch(...signals: (State | Computed)[]) {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot watch signals while frozen');
    }

    for (let i = 0; i < signals.length; i++) {
      const signal = signals[i];
      // Watched already: the call only re-arms the Watcher for it, as in the proposal
      if (smallSetHas(this.#signals, signal)) {
        continue;
      }

      this.#signals = addToSmallSet(this.#signals, signal);
      signal.addSink(this, PRIVATE);
    }

    this.setState('watching', PRIVATE);
  }

  /**
   * Removes the given Signals from the watched set.
   *
   * For each removed Signal, the Watcher is unregistered as a sink. If the
   * Signal's sink set becomes empty as a result, the removal is propagated
   * recursively up through its sources, tearing down the live dependency
   * chain and allowing garbage collection of unwatched nodes.
   *
   * The `unwatched` callback of each Signal (if any) is called with
   * `frozen = true`.
   *
   * If no Signals remain in the watched set, the Watcher transitions back to
   * the `~waiting~` state.
   *
   * @param signals - One or more `State` signals to stop watching.
   * @throws If `frozen` is `true` at the time of the call.
   * @throws If any of the given Signals is not currently being watched.
   *
   * @see Signal algorithms — 'Method: Signal.subtle.Watcher.prototype.unwatch(...signals)'
   */
  public unwatch(...signals: (State | Computed)[]) {
    if (GLOBAL_STATE.frozen) {
      throw new Error('Cannot unwatch signals while frozen');
    }

    for (let i = 0; i < signals.length; i++) {
      const signal = signals[i];
      if (!smallSetHas(this.#signals, signal)) {
        throw new Error('Cannot unwatch a signal that is not being watched');
      }

      this.#signals = deleteFromSmallSet(this.#signals, signal);
      signal.removeSink(this, PRIVATE);
    }

    if (!smallSetSize(this.#signals)) {
      this.setState('waiting', PRIVATE)
    }
  }

  /**
   * Get the current state of the Watcher.
   * @param symbol - The private symbol for prevent external calls.
   */
  public getState(symbol: symbol): WatcherState {
    assertPrivateContext(symbol);
    return this.#state;
  }

  /**
   * Set the current state of the Watcher. A transition the proposal does not have, which only a mistake of the polyfill
   * can ask for, is ignored, and logged in dev mode: a build for production does not check it.
   * @param newState - The new state to set.
   * @param symbol - The private symbol for prevent external calls.
   */
  public setState(newState: WatcherState, symbol: symbol): void {
    assertPrivateContext(symbol);

    if (this.#state === newState) {
      return;
    }

    if (DEV_CODE && !isValidTransition(this.#state, newState)) {
      if (isDevMode()) {
        console.warn(`Invalid state transition from ${this.#state} to ${newState} in Watcher`);
        console.warn(new Error().stack)
      }
      return;
    }

    this.#state = newState
  }

  /**
   * Invokes the notify callback when a watched dependency changes, once: the Watcher then waits in the `~waiting~`
   * state, ignoring the next changes, until `watch` re-arms it. The changes made in the meantime are found with
   * `getPending`.
   *
   * @param symbol - The private symbol for prevent external calls.
   * @throws The exception thrown by the notify callback.
   */
  public notify(symbol: symbol): void {
    assertPrivateContext(symbol);

    if (this.#state !== 'watching') {
      return;
    }

    GLOBAL_STATE.frozen = true;

    try {
      this.setState('pending', PRIVATE)
      this.#notifyCallback.call(this);
    } catch (error) {
      // This log is not present in the TC39 spec, could be removed in next versions
      if (DEV_CODE && isDevMode()) {
        console.error('Error thrown while running a Watcher notify callback:', error);
      }
      throw error;
    } finally {
      /*
        N.B. Deliberate: assigned, never put back by a call, which would overflow too in a recursion of the application
        that overflowed the stack here, leaving every Signal of the page frozen for good
      */
      GLOBAL_STATE.frozen = false;
      this.#state = 'waiting';
    }
  }
}

/**
 * Collects a watched Signal that may hold a stale value: a `Computed` in a `~dirty~` or `~checked~` state (see
 * `Watcher.getPending`).
 *
 * @param signal - The watched Signal.
 * @param pending - The Signals collected.
 */
function collectPending(signal: State<unknown> | Computed<unknown>, pending: Computed<unknown>[]): void {
  if (signal instanceof Computed) {
    const state = signal.getState(PRIVATE);
    if (state === DIRTY || state === CHECKED) {
      pending.push(signal);
    }
  }
}

/**
 * Tells whether a Watcher may go from a state to another one.
 *
 * N.B. Deliberate: a function of the module, not a private method, which a bundler keeps with its class: a build for
 * production leaves it out with the check calling it.
 *
 * @param from - The state the Watcher has.
 * @param to - Another state.
 * @returns `true` when the proposal has the transition.
 */
function isValidTransition(from: WatcherState, to: WatcherState): boolean {
  return from === 'waiting' ? to === 'watching' : to !== 'watching';
}
