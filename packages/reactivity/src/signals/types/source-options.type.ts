/**
 * The options of a signal receiving its values from outside (`fromObservable`, `fromAsyncIterable`).
 *
 * @template Initial - The type of the value until the first one.
 */
export type SourceOptions<Initial> = {
  /**
   * The value until the first one received from each source. Defaults to `undefined`.
   */
  readonly initial: Initial;
};
