import type { WritableComputedOverride } from './writable-computed-override.type';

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
   * The value set, read until a signal the callback read then changes: `undefined` when none is set, or once dropped.
   */
  override: WritableComputedOverride<Value> | undefined;
  /**
   * The signal running the callback.
   */
  readonly source: Signal.Computed<Value>;
  /**
   * The signal set at every write, so that the signal the getter reads runs again.
   */
  readonly written: Signal.State<undefined>;
}
