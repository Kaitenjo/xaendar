/**
 * A value set on a writable computed signal, with the signals its callback read when it was set and their values: it is
 * read while they hold the same values.
 *
 * @template Value - The type of the value.
 */
export type WritableComputedOverride<Value> = {
  /**
   * The value set.
   */
  readonly value: Value;
  /**
   * The signals the callback read when the value was set, each followed by its value then (the error it threw, for
   * one throwing).
   *
   * N.B. Deliberate: one flat array of exact length, `[signal, value, signal, value…]`, instead of an array of pairs,
   * which would allocate one more array per signal. Do not turn it into pairs or a `Map`.
   */
  readonly sources: readonly unknown[];
}
