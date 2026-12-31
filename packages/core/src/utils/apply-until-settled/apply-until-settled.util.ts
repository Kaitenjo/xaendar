import { untracked } from '@xaendar/reactivity';
import { MAX_BLOCK_RENDERS } from '../../costants';

/**
 * Computes what a binding shows and shows it, again as long as what it renders changes a signal the expression read: the
 * effect running is not notified of a write made during its own run (the `onInit` of a component writing what the
 * expression reads), so it looks for one itself.
 *
 * N.B. Deliberate: the expression runs in a `Computed` of its own, whose sources the effect then reads, so that it runs
 * once per change. Compared with the one of another run, a list the expression filters or sorts would be computed two or
 * three times, and a value differing at each run though nothing changed (a new object, the time) could not be told from
 * one the content changed.
 *
 * @param read - The expression, tracked.
 * @param show - Shows its value, untracked: `true` when it rendered something, which may have changed the signals read.
 * @param endless - Gives the message of the error thrown when it never settles.
 * @throws When what is rendered changes the signals `MAX_BLOCK_RENDERS` times in a row.
 */
export function applyUntilSettled<Value>(read: () => Value, show: (value: Value) => boolean, endless: () => string): void {
  let runs = 0;
  const expression = new Signal.Computed(() => {
    runs++;
    return read();
  });
  for (let renders = 1; ; renders++) {
    const value = follow(expression);
    const seen = runs;
    untracked(() => {
      if (show(value)) {
        // Runs the expression again only when a signal it read changed
        settle(expression);
      }
    });
    if (runs === seen) {
      return;
    }

    if (renders === MAX_BLOCK_RENDERS) {
      throw new Error(endless());
    }
  }
}

/**
 * Reads a `Computed`, making the effect running depend on the signals it read instead of on itself.
 *
 * @param expression - The `Computed`.
 * @returns Its value.
 * @throws The error it holds, the signals read until then tracked all the same.
 */
function follow<Value>(expression: Signal.Computed<Value>): Value {
  try {
    return untracked(() => expression.get());
  } finally {
    Signal.subtle.introspectSources(expression).forEach(settle);
  }
}

/**
 * Reads a signal for the dependency alone, or to bring it up to date: an error it holds is the one of who reads its value.
 *
 * @param signal - The signal.
 */
function settle(signal: Signal.State<unknown> | Signal.Computed<unknown>): void {
  try {
    signal.get();
  } catch {
    // Thrown again by the expression, unless it handles it
  }
}
