import type { SignalOptions } from '@xaendar/signals';
import { stateOptions } from '../../utils/state-options/state-options.util';
import { toJson } from '../../utils/to-json/to-json.util';
import { NODE } from '../node/node.symbol';
import type { Signal as SignalType } from '../types/signal.type';
import { untracked } from '../untracked';

/**
 * The prototype shared by every getter returned by {@link signal}: it extends `Function.prototype`, so that the getter
 * stays a function, and holds the `set`, `get` and `update` methods, created once instead of once per signal.
 *
 * N.B. Deliberate: created by a function called at once, marked as pure. esbuild, which the Angular CLI bundles with,
 * drops a call marked as pure only when its arguments are pure too, and neither the read of `Function.prototype` nor a
 * key that is a symbol is, for it: the methods would stay in the bundles using none. Do not call `Object.create` straight.
 */
const SIGNAL_PROTOTYPE = /* @__PURE__ */ (() => Object.create(Function.prototype, {
  set: {
    /**
     * Sets the value of the underlying {@link Signal.State}.
     *
     * @param value - The new value.
     */
    value(value: unknown): void {
      this(NODE).set(value);
    }
  },
  get: {
    /**
     * Reads the value of the underlying {@link Signal.State}.
     *
     * @returns The current value.
     */
    value(): unknown {
      return this();
    }
  },
  toJSON: { value: toJson },
  asReadonly: {
    /**
     * Gives the signal itself, which the type of the result shows without its `set` and `update`.
     *
     * N.B. Deliberate: no wrapper and no check at run time, which would be another signal with a `set` of its own and
     * more memory for each one: the protection is the type-check's. Do not return a copy.
     *
     * @returns The signal.
     */
    value(): unknown {
      return this;
    }
  },
  update: {
    /**
     * Sets the value of the underlying {@link Signal.State} to the one derived from the previous value, read untracked.
     *
     * @param updater - Function receiving the previous value and returning the next one.
     */
    value(updater: (previous: unknown) => unknown): void {
      const node = this(NODE);
      node.set(updater(untracked(() => node.get())));
    }
  }
}))();

/**
 * Creates a writable reactive signal.
 *
 * Returns a callable getter that reads the current value, whose prototype holds the `get` and `set`
 * of the underlying {@link Signal.State} and an `update` method to derive the next value from the previous one.
 *
 * N.B. Deliberate, to save memory: the getter keeps the state in its closure and gives it to the methods of its
 * prototype when called with {@link NODE}, instead of keeping it in a property of its own too, which cost every signal
 * the array of its properties (20 bytes) on top of the context of the closure. The call without argument is told first,
 * so that reading the signal costs nothing more; any other argument reads the value, as a function ignoring its
 * arguments does (`items.map(count)`). Do not give the getter properties of its own.
 *
 * `JSON.stringify` writes the value of a signal, tracked as any read: the getters have a `toJSON`, which the types leave out,
 * so that no editor suggests it at each signal.
 *
 * The options are in `NoInfer`, as the ones of every function creating a signal: `T` comes from the value alone, else
 * the options of a `SignalOptions<number>`, or a `watched` reading its `this`, would make `signal(1, options)` a signal of `1`.
 *
 * @template T - The type of the stored value. Defaults to `unknown`.
 * @param value - The initial value of the signal.
 * @param options - Configuration options for the signal.
 * @returns A {@link SignalType} instance.
 */
export function signal<T = unknown>(value: T, options?: NoInfer<SignalOptions<T>>): SignalType<T> {
  const node = new Signal.State(value, stateOptions(options));
  return Object.setPrototypeOf((key?: unknown) => key === undefined || key !== NODE ? node.get() : node, SIGNAL_PROTOTYPE);
}
