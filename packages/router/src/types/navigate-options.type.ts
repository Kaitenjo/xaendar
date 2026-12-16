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
   * Animates the navigation with a view transition, or not, whatever the `viewTransitions` option of `provideRouter`.
   */
  readonly viewTransition?: boolean;
};
