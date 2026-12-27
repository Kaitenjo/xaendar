import type { SignalOptions } from '@xaendar/signals';

/**
 * Prepares the options of a signal for the `Signal.State` holding its value, whatever `Signal` the page has: `watched`
 * and `unwatched` are given under the symbols of the TC39 proposal too, the only names another implementation knows.
 *
 * N.B. Deliberate, to save memory: the options without them, as nearly all are, are given as they are. Do not copy them.
 *
 * @template T - The type of the value.
 * @param options - The options of the signal.
 * @returns The options of its state.
 */
export function stateOptions<T>(options: SignalOptions<T> | undefined): SignalOptions<T> | undefined {
  if (!options?.watched && !options?.unwatched) {
    return options;
  }

  const { equals, watched, unwatched } = options;
  return { equals, watched, unwatched, [Signal.subtle.watched]: watched, [Signal.subtle.unwatched]: unwatched } as SignalOptions<T>;
}
