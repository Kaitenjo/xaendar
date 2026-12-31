/**
 * The global of the TC39 signals, as far as this package needs it: it has none of its own, and an application may load none.
 */
type SignalsHost = {
  /**
   * The namespace of the signals, `undefined` when nothing loaded them.
   */
  readonly Signal?: {
    readonly subtle: {
      untrack<Value>(fn: () => Value): Value;
    };
  };
};

/**
 * Runs the code of a provider out of the effect or of the computed injecting it, if any, which would otherwise run again
 * when a signal that code reads changes.
 *
 * @template Value - The type of what the code returns.
 * @param run - The code.
 * @returns What it returns.
 * @throws What it throws.
 */
export function untracked<Value>(run: () => Value): Value {
  const { Signal: signals } = globalThis as SignalsHost;
  return signals ? signals.subtle.untrack(run) : run();
}
