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
   * one throwing) and, for a Computed, the `Signal.State`s it depends on with their values (`[state, value…]`), which
   * tell it unchanged without reading it: a Computed without sinks gives a new object at every read.
   *
   * N.B. Deliberate: one flat array of exact length, `[signal, value, states, signal, value, states…]`, instead of an
   * array of triples, which would allocate one more array per signal. Do not turn it into triples or a `Map`.
   */
  readonly sources: readonly unknown[];
}
