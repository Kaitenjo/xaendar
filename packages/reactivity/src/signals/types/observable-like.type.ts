/**
 * What `fromObservable` reads: the observables of RxJS and of the libraries as it, and the ones of the browser
 * (`element.when('click')`), told by their `subscribe` alone.
 */
export type ObservableLike = {
  /**
   * Starts an observer, which receives the values and the error.
   *
   * @param observer - Receives them.
   * @param options - The signal stopping the observer, which the observables of the browser read.
   * @returns What stops the observer: a subscription or a function, nothing when `options` does.
   */
  subscribe(observer: any, options?: any): unknown;
};
