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
   * Looks for a new version now, or once the page is loaded and the service worker registered; when it could not be registered, or
   * its first installation failed, tries again. In development and in a browser without service workers there is nothing to look for.
   *
   * @returns Whether there is a new version: `available`, or being downloaded, and then `available` changes at the end. Rejected
   *   when the browser could not look: the server cannot be reached, or the service worker could not be registered.
   */
  readonly check: () => Promise<boolean>;
};
