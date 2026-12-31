/**
 * The navigation the router handles, until its page shows or it ends otherwise: given by `router.navigating()`.
 */
export type PendingNavigation = {
  /**
   * The URL of the destination, absolute.
   */
  readonly url: string;
  /**
   * The path of the destination, from the root of the application.
   */
  readonly path: string;
  /**
   * How the navigation happens: `'initial'` for the URL the page opens on, `'reload'` for `refresh()` (a reload of the
   * document is no navigation of the router).
   */
  readonly navigationType: NavigationType | 'initial';
};
