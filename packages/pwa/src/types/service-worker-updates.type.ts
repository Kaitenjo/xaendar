/**
 * The updates of an application, a store any framework reads: `subscribe` and `available` make a signal
 * (`fromExternal(updates.subscribe, () => updates.available)`), or the state of a component.
 */
export type ServiceWorkerUpdates = {
  /**
   * Whether a newer version than the one the page runs is ready: the page goes on with its own until it is loaded again.
   */
  readonly available: boolean;
  /**
   * Listens to `available`.
   *
   * @param listener - Called once it changes.
   * @returns What stops listening.
   */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Loads the page again with the new version, when one is available: what the user typed and did not save is lost, so
   * let them choose the moment.
   */
  readonly apply: () => void;
  /**
   * Looks for a new version now.
   *
   * @returns Once the browser looked: a version it finds is downloaded first, then `available` changes. Rejected when the
   *   server cannot be reached.
   */
  readonly check: () => Promise<void>;
};
