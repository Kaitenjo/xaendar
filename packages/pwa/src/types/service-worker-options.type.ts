/**
 * The options of `registerServiceWorker`.
 */
export type ServiceWorkerOptions = {
  /**
   * The URL of the service worker. Defaults to the one the plugin (`@xaendar/pwa/vite`) wrote in the build; in development, where
   * there is none, nothing is registered.
   */
  readonly url?: string;
  /**
   * How often a page left open looks for a new version, in milliseconds: an hour by default, `0` for never, 24 days at
   * most, the longest a browser waits. The browser looks for one each time a page is loaded.
   */
  readonly checkEvery?: number;
};
