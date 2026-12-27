/**
 * The state of a writable computed signal, which its getter gives when called with `WRITABLE_RUN`.
 *
 * @template Value - The type of the value.
 */
export type WritableComputedRun<Value> = {
  /**
   * The last value given to the readers, passed to the callback as its previous value: `undefined` before the first.
   */
  value: Value | undefined;
  /**
   * Whether `value` was set after the last run of the callback, which drops it.
   */
  overridden: boolean;
  /**
   * The signal running the callback, never throwing: it gives an object standing for the error of the callback.
   */
  readonly source: Signal.Computed<unknown>;
  /**
   * The signal set at every write, so that the signal the getter reads runs again.
   */
  readonly written: Signal.State<undefined>;
}
