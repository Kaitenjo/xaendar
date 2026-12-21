import type { HrefOptions } from './href-options.type';

/**
 * The options of `router.navigate`.
 */
export type NavigateOptions = HrefOptions & {
  /**
   * Data the navigation carries out of the URL, read by `router.data()`: kept in the state of the history entry, so
   * back, forward and reloads give it again. It must be structured-cloneable (no function, no instance of a class of
   * its own).
   */
  readonly data?: unknown;
  /**
   * Replaces the current history entry instead of adding one.
   */
  readonly replace?: boolean;
  /**
   * Navigates even to the current URL, creating the elements of the routes again.
   */
  readonly force?: boolean;
  /**
   * Animates the navigation with a view transition, or not, whatever `withViewTransitions()` says: the router animates only with that feature.
   */
  readonly viewTransition?: boolean;
  /**
   * Where the page is scrolled once shown: `'auto'` (by default) to the element of the fragment, else the top;
   * `'preserve'` leaves the scroll position as it is, for a navigation changing the page in place (a switch of
   * language, a tab or a filter in the query). Back, forward and reloads always get the position the browser restores.
   */
  readonly scroll?: 'auto' | 'preserve';
};
