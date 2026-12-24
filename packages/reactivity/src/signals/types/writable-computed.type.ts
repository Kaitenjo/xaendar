import type { Computed } from './computed.type';

/**
 * A computed signal whose value can also be set, as `computed(callback, { writable: true })` creates it: the value set
 * is read until a signal the callback reads changes, then the callback derives it again, receiving the previous value.
 *
 * Callable as a function and with `get` to read the current value, like {@link Computed}.
 *
 * @template Value - The type of the value. Defaults to `unknown`.
 */
export type WritableComputed<Value = unknown> = Computed<Value> & {
  /**
   * Sets the value, read until a signal the callback reads changes.
   *
   * @param value - The new value.
   */
  set(value: Value): void;
  /**
   * Sets the value to the one derived from the current value, read untracked.
   *
   * @param updater - Function receiving the current value and returning the next one.
   */
  update(updater: (previous: Value) => Value): void;
  /**
   * Gives the signal typed without its `set` and `update`, to expose it to code that must not write it. It returns the
   * signal itself, not a copy: the protection is the one of the type-check.
   *
   * @returns The same signal, as a {@link Computed}.
   */
  asReadonly(): Computed<Value>;
}
