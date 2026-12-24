/**
 * What the function of `fromAsyncIterable` receives.
 */
export type IterableContext = {
  /**
   * Aborted once the iteration is over: nothing reads the signal any more, or a signal the function read changed. To
   * give to the request the iterable reads.
   */
  readonly abortSignal: AbortSignal;
};
