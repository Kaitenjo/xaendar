import { SignalOptions } from '@xaendar/signals';
import { DEV_MODE } from '../../utils/dev-mode/dev-mode.util';
import { COMPUTED_PROTOTYPE } from '../computed/computed';
import { NODE } from '../node/node.symbol';
import type { WritableComputed } from '../types/writable-computed.type';
import { untracked } from '../untracked';

/**
 * The prototype shared by every getter returned by {@link writableComputed}: it extends the one of the computed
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
      setWritableComputed(this(NODE), value);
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
      setWritableComputed(node, updater(untracked(() => node.get())));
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
 * The options of `written` and of `source`, never equal: they tell the node of every write and of every rerun, since one
 * deriving its cached value drops the value set too. Only the `equals` of the node filters what the readers are told of.
 */
const NEVER_EQUAL = { equals: (): boolean => false };

/**
 * The signal set at every write of a writable computed signal.
 */
type WrittenState = Signal.State<undefined> & {
  /**
   * The node of the writable computed signal, in development only: the devtools see a write by the state it sets.
   */
  writes?: Signal.Computed<unknown>;
  /**
   * What tells whether two values are the same for the readers, in development only.
   */
  equals?: (previous: unknown, next: unknown) => boolean;
  /**
   * The value being replaced, while the state is set, in development only: the node already holds the new one.
   */
  previous?: unknown;
  /**
   * Whether the readers were given the error of the callback, and no value, in development only: any value set is then new.
   */
  failed?: boolean;
};

/**
 * The class of the nodes, defined by the first signal created (see {@link defineWritableClass}).
 */
let WritableClass: ReturnType<typeof defineWritableClass> | undefined;

/**
 * Defines the class of the nodes, a subclass of `Signal.Computed`, once: by the first signal created instead of at module
 * level, since `Signal` is installed by `loadSignals()`, as the class of the effects is. The state of the signal is in
 * the fields of its node, with no object nor function of its own.
 *
 * @returns The class.
 */
function defineWritableClass() {
  return class WritableNode extends Signal.Computed<unknown> {
    /**
     * The function deriving the value.
     */
    public readonly callback: (this: Signal.Computed<unknown>, previous: unknown) => unknown;
    /**
     * The signal set at every write, so that the node runs again.
     */
    public readonly written: WrittenState = new Signal.State(undefined, NEVER_EQUAL);
    /**
     * The signal running the callback once a value was set, `undefined` until then: the node runs it itself.
     */
    public source: Signal.Computed<unknown> | undefined;
    /**
     * The last value, set or derived, given to the callback as the previous one: `undefined` before the first.
     */
    public value: unknown;
    /**
     * Whether `value` was set after the last run of the callback, which drops it.
     */
    public overridden = false;

    /**
     * Creates the node, without running anything.
     *
     * @param callback - The function deriving the value.
     * @param options - The `equals` the readers are told of a new value with.
     */
    constructor(callback: (this: Signal.Computed<unknown>, previous: unknown) => unknown, options: Pick<SignalOptions<unknown>, 'equals'> | undefined) {
      super(readWritableComputed as () => unknown, options);
      this.callback = callback;
      if (DEV_MODE) {
        this.written.writes = this;
        this.written.equals = options?.equals ?? Object.is;
      }
    }
  };
}

/**
 * The node of a writable computed signal.
 */
type WritableNode = InstanceType<ReturnType<typeof defineWritableClass>>;

/**
 * Creates a computed signal whose value can also be set: the value set is read until a signal the callback reads
 * changes, then the callback derives it again.
 *
 * The callback receives the previous value, the one set or the one it derived, `undefined` on its first run: it can
 * keep a choice of the user while it is still valid (the selected item of a list, while the list holds it).
 *
 * The node the getter reads runs the callback itself until a value is set. The first `set()` creates `source`, a
 * {@link Signal.Computed} running it from then on: the value set is read until `source` runs again.
 *
 * N.B. Deliberate: a function of its own, not an option of {@link computed}, so that an application setting no computed
 * signal does not link it; two signals for each one, the node and `written`, and a third only for the ones set, most
 * being created in the rows of a list and never set. The polyfill could hold a value set in its `Computed` with no
 * signal more, but with a method the proposal does not have, which native signals would lack. A value set is dropped by
 * the run of the callback that follows it: a `Computed`, watched or not, runs again only once a signal it read changed.
 * Do not compare the values of those signals instead: a resource or a live signal holds none in its node, and the
 * signals under a list are thousands.
 *
 * @template Value - The type of the value. Defaults to `unknown`.
 * @param callback - The function deriving the value from other signals and from the previous value. It is invoked with a
 *   {@link Signal.Computed} as `this`, not with the returned getter.
 * @param options - The `equals` the readers are told of a new value with.
 * @returns A {@link WritableComputed} instance.
 */
export function writableComputed<Value = unknown>(callback: (this: Signal.Computed<Value>, previous: Value | undefined) => Value, options?: NoInfer<Pick<SignalOptions<Value>, 'equals'>>): WritableComputed<Value> {
  WritableClass ??= defineWritableClass();
  // The getter keeps its node in its closure, and gives it when called with its key (see `signal`)
  const node = new WritableClass(callback as WritableNode['callback'], options as Pick<SignalOptions<unknown>, 'equals'> | undefined);
  return Object.setPrototypeOf((key?: unknown) => key === undefined || key !== NODE ? node.get() : node, WRITABLE_COMPUTED_PROTOTYPE);
}

/**
 * Gives the value of a writable computed signal, as the computation of its node: the one set until the callback runs
 * again, else the one it derives. `source` is read in both cases, so that the signals the callback reads are
 * dependencies and tell of their changes.
 *
 * @returns The value, kept as the previous one of the next run.
 * @throws The error of the callback, when no value set hides it.
 */
function readWritableComputed(this: WritableNode): unknown {
  this.written.get();
  let derived: unknown;
  try {
    derived = this.source ? this.source.get() : this.callback(this.value);
  } catch (error) {
    // The value set hides the error of the callback, until a signal it read changes
    if (!this.overridden) {
      if (DEV_MODE) {
        this.written.failed = true;
      }

      throw error;
    }
  }

  if (DEV_MODE) {
    this.written.failed = false;
  }

  // Told after `source` was read, whose rerun clears it
  return this.overridden ? this.value : this.value = derived;
}

/**
 * Sets the value of a writable computed signal, read until a signal the callback reads changes: the callback runs first,
 * when it must, from the value set, so that a change made before the write does not drop it.
 *
 * @param node - The node of the signal.
 * @param value - The new value.
 */
function setWritableComputed(node: WritableNode, value: unknown): void {
  if (DEV_MODE) {
    node.written.previous = node.value;
  }

  node.value = value;
  const source = node.source ??= new Signal.Computed<unknown>(function (this: Signal.Computed<unknown>) {
    node.overridden = false;
    return node.callback.call(this, node.value);
  }, NEVER_EQUAL);
  try {
    untracked(() => source.get());
  } catch {
    // The value set hides the error
  }

  node.overridden = true;
  node.written.set(undefined);
  if (DEV_MODE) {
    node.written.previous = undefined;
  }
}
