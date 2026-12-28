import { SignalOptions } from '@xaendar/signals';
import { NODE } from '../node/node.symbol';
import { Computed } from '../types/computed.type';
import type { WritableComputedRun } from '../types/writable-computed-run.type';
import type { WritableComputed } from '../types/writable-computed.type';
import { untracked } from '../untracked';
import { WRITABLE_RUN } from '../writable-run/writable-run.symbol';

/**
 * The prototype shared by every getter returned by {@link computed}: it extends `Function.prototype`, so that the
 * getter stays a function, and holds the `get` method, created once instead of once per computed signal.
 */
export const COMPUTED_PROTOTYPE = /* @__PURE__ */ Object.create(Function.prototype, {
  get: {
    /**
     * Reads the value of the underlying {@link Signal.Computed}, recomputing it if any dependency changed.
     *
     * @returns The current value.
     */
    value(): unknown {
      return this();
    }
  }
});

/**
 * The prototype shared by every getter returned by {@link computed} with `writable`: it extends the one of the computed
 * signals, adding `set`, `update` and `asReadonly`, created once instead of once per signal.
 */
const WRITABLE_COMPUTED_PROTOTYPE = /* @__PURE__ */ Object.create(COMPUTED_PROTOTYPE, {
  set: {
    /**
     * Sets the value, read until the callback runs again.
     *
     * @param value - The new value.
     */
    value(value: unknown): void {
      setWritableComputed(this(WRITABLE_RUN), value);
    }
  },
  update: {
    /**
     * Sets the value to the one derived from the current value, read untracked.
     *
     * @param updater - Function receiving the current value and returning the next one.
     */
    value(updater: (previous: unknown) => unknown): void {
      const node = this(NODE);
      setWritableComputed(this(WRITABLE_RUN), updater(untracked(() => node.get())));
    }
  },
  asReadonly: {
    /**
     * Gives the signal itself, which the type of the result shows without its `set` and `update`.
     *
     * N.B. Deliberate: no wrapper and no check at run time, as for `signal`: the protection is the type-check's. Do not
     * return a copy.
     *
     * @returns The signal.
     */
    value(): unknown {
      return this;
    }
  }
});

/**
 * Never equal: the signal a writable computed signal is set through tells its readers of every write.
 *
 * @returns `false`.
 */
const NEVER_EQUAL = (): boolean => false;

/**
 * Creates a read-only computed signal whose value is derived from other signals.
 *
 * The value is computed lazily on the first read and cached: it is computed again
 * only when read after a signal it depends on has changed.
 *
 * Returns a callable getter that reads the current value, whose prototype holds the
 * `get` method of the underlying {@link Signal.Computed}.
 *
 * @template Value - The type of the computed value. Defaults to `unknown`.
 * @param value - The function deriving the value from other signals. It is invoked with the
 *   underlying {@link Signal.Computed} as `this`, not with the returned getter.
 * @param options - Configuration options for the underlying signal: only `equals`.
 * @returns A {@link Computed} instance.
 */
export function computed<Value = unknown>(value: (this: Signal.Computed<Value>) => Value, options?: Pick<SignalOptions<Value>, 'equals'> & { writable?: false }): Computed<Value>;
/**
 * Creates a computed signal whose value can also be set: the value set is read until a signal the callback reads
 * changes, then the callback derives it again.
 *
 * The callback receives the previous value, the one set or the one it derived, `undefined` on its first run: it can
 * keep a choice of the user while it is still valid (the selected item of a list, while the list holds it).
 *
 * @template Value - The type of the value. Defaults to `unknown`.
 * @param value - The function deriving the value from other signals and from the previous value. It is invoked with a
 *   {@link Signal.Computed} as `this`, not with the returned getter.
 * @param options - `writable: true`, and the `equals` the readers are told of a new value with.
 * @returns A {@link WritableComputed} instance.
 */
export function computed<Value = unknown>(value: (this: Signal.Computed<Value>, previous: Value | undefined) => Value, options: Pick<SignalOptions<Value>, 'equals'> & { writable: true }): WritableComputed<Value>;
/**
 * Creates a computed signal, writable when `options.writable` is `true` (see the overloads).
 *
 * @template Value - The type of the value.
 * @param value - The function deriving the value.
 * @param options - `equals`, and `writable`.
 * @returns A {@link Computed}, or a {@link WritableComputed} when `writable`.
 */
export function computed<Value = unknown>(value: (this: Signal.Computed<Value>, previous?: Value) => Value, options?: Pick<SignalOptions<Value>, 'equals'> & { writable?: boolean }): Computed<Value> | WritableComputed<Value> {
  if (options?.writable) {
    return writableComputed(value, options);
  }

  // The getter keeps its node in its closure, and gives it when called with its key (see `signal`)
  const node = new Signal.Computed(value, options);
  return Object.setPrototypeOf((key?: unknown) => key === undefined || key !== NODE ? node.get() : node, COMPUTED_PROTOTYPE);
}

/**
 * Creates a writable computed signal: a {@link Signal.Computed} running the callback (`source`), a {@link Signal.State}
 * set at every write (`written`), and the {@link Signal.Computed} the getter reads, giving the value set while the
 * signals the callback read when it was set hold the same values, else the value the callback derives. `source` tells
 * `node` of every rerun (`equals` never true), since a rerun deriving its cached value may still drop a value set: only
 * `node`'s `equals` filters what the readers are told of.
 *
 * N.B. Deliberate: three signals for each writable computed, only when `writable` is asked, so that every other
 * computed stays one signal. The polyfill could hold a value set in its `Computed` with no signal more, but with a
 * method the proposal does not have, which native signals would lack. A value set is dropped when a signal the callback
 * read changes, told by comparing their values, not by counting the runs of the callback: a `Computed` without sinks
 * runs its callback at every read. Do not make every computed writable, nor set the value through the internals of the
 * polyfill.
 *
 * @template Value - The type of the value.
 * @param callback - The function deriving the value from other signals and from the previous value.
 * @param options - The `equals` the readers are told of a new value with.
 * @returns The getter.
 */
function writableComputed<Value>(callback: (this: Signal.Computed<Value>, previous: Value | undefined) => Value, options: Pick<SignalOptions<Value>, 'equals'>): WritableComputed<Value> {
  const run: WritableComputedRun<Value> = {
    value: undefined,
    override: undefined,
    // Never equal: a rerun deriving the value cached before a write must still reach `node`, which drops the value set
    source: new Signal.Computed(function (this: Signal.Computed<Value>) {
      return callback.call(this, run.value);
    }, { equals: NEVER_EQUAL }),
    written: new Signal.State(undefined, { equals: NEVER_EQUAL })
  };
  const node = new Signal.Computed(() => readWritableComputed(run), { equals: options.equals });
  // The getter keeps its node and its state in its closure, and gives them when called with their keys (see `signal`)
  return Object.setPrototypeOf((key?: unknown) => key === undefined ? node.get() : readKey(key, node, run), WRITABLE_COMPUTED_PROTOTYPE);
}

/**
 * Answers a getter of a writable computed signal called with an argument: its node for {@link NODE}, its state for
 * {@link WRITABLE_RUN}, and its value for anything else, as a function ignoring its arguments does.
 *
 * @template Value - The type of the value.
 * @param key - The argument the getter was called with.
 * @param node - The node the getter reads.
 * @param run - The state of the writable computed signal.
 * @returns The node, the state or the value.
 */
function readKey<Value>(key: unknown, node: Signal.Computed<Value>, run: WritableComputedRun<Value>): unknown {
  switch (key) {
    case NODE:
      return node;

    case WRITABLE_RUN:
      return run;

    default:
      return node.get();
  }
}

/**
 * Gives the value of a writable computed signal: the one set while the signals the callback read then hold the same
 * values, else the one the callback derives, dropping the value set. The callback runs in both cases, so that the
 * signals it reads are dependencies and tell of their changes.
 *
 * @template Value - The type of the value.
 * @param run - The state of the signal.
 * @returns The value, kept as the previous one of the next run.
 * @throws The error of the callback, when no value set hides it.
 */
function readWritableComputed<Value>(run: WritableComputedRun<Value>): Value {
  run.written.get();
  const override = run.override;
  if (override !== undefined && !haveChanged(override.sources)) {
    try {
      run.source.get();
    } catch {
      // The value set hides the error of the callback, until a signal it read changes
    }

    return run.value = override.value;
  }

  // Plain state, not a signal: dropping the value set changes nothing a reader was told of
  run.override = undefined;
  return run.value = run.source.get();
}

/**
 * Sets the value of a writable computed signal, read while the signals the callback reads now hold the same values: the
 * callback runs first, from the value set, to know them.
 *
 * @template Value - The type of the value.
 * @param run - The state of the signal.
 * @param value - The new value.
 */
function setWritableComputed<Value>(run: WritableComputedRun<Value>, value: Value): void {
  run.value = value;
  try {
    untracked(() => run.source.get());
  } catch {
    // The signals read until the error count as well
  }

  const sources = Signal.subtle.introspectSources(run.source);
  const snapshot = new Array<unknown>(sources.length * 3);
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    snapshot[i * 3] = source;
    // Read first: a Computed without sinks evaluates then, and its sources are the ones of this evaluation
    snapshot[i * 3 + 1] = readSource(source);
    snapshot[i * 3 + 2] = source instanceof Signal.Computed ? collectStates(source, [], new Set()) : undefined;
  }

  run.override = { value, sources: snapshot };
  run.written.set(undefined);
}

/**
 * Collects the `Signal.State`s a Computed depends on, through the Computed it reads, each followed by its value.
 *
 * @param computed - The Computed, evaluated.
 * @param states - The array collecting them, `[state, value, state, value…]`.
 * @param seen - The signals already visited, a signal read through several Computed being collected once.
 * @returns `states`.
 */
function collectStates(computed: Signal.Computed<unknown>, states: unknown[], seen: Set<unknown>): unknown[] {
  const sources = Signal.subtle.introspectSources(computed);
  for (let i = 0; i < sources.length; i++) {
    const source = sources[i];
    if (!seen.has(source)) {
      seen.add(source);
      source instanceof Signal.Computed ? collectStates(source, states, seen) : states.push(source, readSource(source));
    }
  }

  return states;
}

/**
 * Tells whether a signal of a snapshot holds another value than the one it held then. A Computed whose `Signal.State`s
 * hold the same values counts as unchanged without reading it: without sinks it evaluates at every read, and a value
 * it creates anew (an array it filters) is never the one it gave then.
 *
 * @param sources - The snapshot, `[signal, value, states, signal, value, states…]`, `states` being what
 *   {@link collectStates} collects for a Computed, `undefined` for a `Signal.State`.
 * @returns `true` when one of the signals changed.
 */
function haveChanged(sources: readonly unknown[]): boolean {
  for (let i = 0; i < sources.length; i += 3) {
    const states = sources[i + 2] as readonly unknown[] | undefined;
    if ((states === undefined || statesChanged(states)) && !Object.is(readSource(sources[i] as Signal.State<unknown> | Signal.Computed<unknown>), sources[i + 1])) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether a `Signal.State` collected by {@link collectStates} holds another value than the one it held then.
 *
 * @param states - The states, `[state, value, state, value…]`.
 * @returns `true` when one of them changed.
 */
function statesChanged(states: readonly unknown[]): boolean {
  for (let i = 0; i < states.length; i += 2) {
    if (!Object.is(readSource(states[i] as Signal.State<unknown>), states[i + 1])) {
      return true;
    }
  }

  return false;
}

/**
 * Reads a signal without tracking it.
 *
 * @param source - The signal.
 * @returns Its value, or the error it throws.
 */
function readSource(source: Signal.State<unknown> | Signal.Computed<unknown>): unknown {
  try {
    return untracked(() => source.get());
  } catch (error) {
    return error;
  }
}
