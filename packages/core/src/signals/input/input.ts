import { _NODE as NODE, _stateOptions as stateOptions, _toJson as toJson } from '@xaendar/reactivity';
import { InputSignalOptions } from '../types/input-signal.options.type';
import { InputSignal } from '../types/input-signal.type';
import { INITIAL_VALUE, INPUT_SIGNAL_INSTANCE_SYMBOL, TRANSFORM } from './input-instance.symbol';
import { assertPrivateContext } from './input-set.symbol';

/**
 * The prototype shared by every getter returned by {@link input}: it extends `Function.prototype`, so that the getter
 * stays a function, and holds the `set`, `reset` and `get` methods and the {@link INPUT_SIGNAL_INSTANCE_SYMBOL} mark,
 * created once instead of once per input. The `transform` and the initial value of each input are kept by its getter.
 * The prototype of the models extends it (see `model`).
 *
 * N.B. Deliberate: created by a function called at once, marked as pure. esbuild, which the Angular CLI bundles with,
 * drops a call marked as pure only when its arguments are pure too, and neither the read of `Function.prototype` nor a
 * key that is a symbol is, for it: the methods would stay in the bundles using none. Do not call `Object.create` straight.
 */
export const INPUT_PROTOTYPE = /* @__PURE__ */ (() => Object.create(Function.prototype, {
  set: {
    /**
     * Sets the value of the underlying {@link Signal.State}, converted by the `transform` of the input if it has one.
     *
     * @param newValue - The value coming from outside, before the `transform`.
     * @param symbol - The internal {@link INPUT_SIGNAL_SET_SYMBOL}, proving the caller is the framework.
     * @throws {Error} If `symbol` is not {@link INPUT_SIGNAL_SET_SYMBOL}.
     */
    value(newValue: unknown, symbol: symbol): void {
      assertPrivateContext(symbol);
      const transform = this(TRANSFORM);
      this(NODE).set(transform ? transform(newValue) : newValue);
    }
  },
  reset: {
    /**
     * Sets the underlying {@link Signal.State} back to the initial value of the input, without applying the `transform`.
     *
     * @param symbol - The internal {@link INPUT_SIGNAL_SET_SYMBOL}, proving the caller is the framework.
     * @throws {Error} If `symbol` is not {@link INPUT_SIGNAL_SET_SYMBOL}.
     */
    value(symbol: symbol): void {
      assertPrivateContext(symbol);
      this(NODE).set(this(INITIAL_VALUE));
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
  [INPUT_SIGNAL_INSTANCE_SYMBOL]: { value: true }
}))();

/**
 * Creates an `InputSignal` — a specialized reactive state designed for use
 * as a property signal in web components.
 *
 * Unlike a plain `Signal.State`, the `set` method of an `InputSignal` is
 * restricted to internal callers (identified by the private symbol) and
 * accepts an optional `transform` function that converts incoming values
 * (e.g. raw HTML attribute strings) into the internally stored type before
 * updating the signal. The internal `reset` method sets it back to its initial
 * value, without applying the `transform`.
 *
 * N.B. Deliberate, to save memory: the getter keeps its state, its initial value and its options in its closure, and
 * gives them to the methods of its prototype when called with their keys (see {@link readKey}), instead of three
 * properties of its own, which cost every input the array of its properties on top of the context of the closure. The
 * options are the ones it is given, kept as they are: an object is created for `watched` and `unwatched` alone (see
 * `stateOptions`). Do not give the getter properties of its own, nor copy the options.
 *
 * @param value - The initial value of the signal.
 * @param options - Optional configuration including an equality function,
 *   lifecycle hooks, and a `transform` function applied to incoming values.
 * @returns A new `InputSignal` instance.
 */
export function input<ActualValue = unknown, IncomingValue = ActualValue>(value?: ActualValue, options?: InputSignalOptions<ActualValue, IncomingValue>): InputSignal<ActualValue, IncomingValue> {
  const node = new Signal.State<ActualValue>(value as ActualValue, stateOptions(options));
  return Object.setPrototypeOf((key?: unknown) => key === undefined ? node.get() : readKey(key, node, value, options), INPUT_PROTOTYPE);
}

/**
 * Answers the getter of an input called with an argument: its state for {@link NODE}, its `transform` for
 * {@link TRANSFORM}, its initial value for {@link INITIAL_VALUE}, and its value for anything else, as a function ignoring
 * its arguments does.
 *
 * @template ActualValue - The type of the value the input holds.
 * @template IncomingValue - The type of the values the input accepts, before its `transform`.
 * @param key - The argument the getter was called with.
 * @param node - The state of the input.
 * @param initialValue - The initial value of the input.
 * @param options - The options of the input.
 * @returns The state, the `transform`, the initial value or the value.
 */
function readKey<ActualValue, IncomingValue>(key: unknown, node: Signal.State<ActualValue>, initialValue: ActualValue | undefined, options: InputSignalOptions<ActualValue, IncomingValue> | undefined): unknown {
  switch (key) {
    case NODE:
      return node;

    case TRANSFORM:
      return options?.transform;

    case INITIAL_VALUE:
      return initialValue;

    default:
      return node.get();
  }
}
