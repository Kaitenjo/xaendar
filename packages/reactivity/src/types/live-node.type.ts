import type { NoArgsFunction, NoArgsVoidFunction } from '@xaendar/types';

/**
 * The node of a signal whose value comes from outside of the signals, or later (see `liveSignal`).
 */
export type LiveNode = Signal.State<undefined> & {
  /**
   * Starts following what gives the values, telling them with `deliver`, and returns what stops it.
   */
  readonly start: (node: LiveNode) => NoArgsVoidFunction | void;
  /**
   * Gives the value while nothing is followed, `undefined` when the last one received is kept.
   */
  readonly idle: NoArgsFunction<unknown> | undefined;
  /**
   * The last value.
   */
  value: unknown;
  /**
   * Whether something read another value than {@link value}, or the error of `idle`: the next one is then told, whatever it
   * is.
   */
  diverged: boolean;
  /**
   * The error reading the signal throws while {@link failed}.
   */
  error: unknown;
  /**
   * Whether what the signal follows failed after the last value: forgotten once it stops, so that reading it again
   * follows it again.
   */
  failed: boolean;
  /**
   * Whether something live reads the signal.
   */
  wanted: boolean;
  /**
   * Whether the values are followed: what {@link wanted} becomes in a microtask.
   */
  started: boolean;
  /**
   * Whether the microtask giving {@link started} the value of {@link wanted} is queued.
   */
  scheduled: boolean;
  /**
   * What stops following the values, while they are followed.
   */
  stop: NoArgsVoidFunction | void;
};
