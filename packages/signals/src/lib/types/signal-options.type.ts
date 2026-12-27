import type { SignalEqual } from './signal-equal.type';

/**
 * Configuration options for creating a `State` or `Computed` signal.
 *
 * @template T - The value type held by the signal.
 */
export type SignalOptions<T> = {
  /**
   * Custom comparison function between old and new value. Default: Object.is.
   * The signal is passed in as the this value for context.
   */
  equals?: SignalEqual<T>;
  /**
   * Callback called when isWatched becomes true, if it was previously false, with the `State` as `this`: a `Computed`
   * has no such option.
   */
  watched?: (this: Signal.State<T>) => void;
  /**
   * Callback called whenever isWatched becomes false, if it was previously true, with the `State` as `this`.
   */
  unwatched?: (this: Signal.State<T>) => void;
}
