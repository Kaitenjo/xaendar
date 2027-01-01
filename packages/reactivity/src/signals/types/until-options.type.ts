/**
 * The options of `until`.
 */
export type UntilOptions = {
  /**
   * Gives up the wait once aborted: the promise rejects with its `reason`, and the source is no longer followed. In a
   * guard of `@xaendar/router`, the `signal` it receives.
   */
  readonly abortSignal?: AbortSignal;
};
