import type { HydrationMismatch } from './hydration-mismatch.type';

/**
 * What a hydration observed by `observeHydration` of `@xaendar/ssr/testing` did other than adopting the HTML of the
 * server: its differences and its errors.
 */
export type HydrationReport = {
  /**
   * The differences between the HTML of the server and the DOM of the browser: the warnings first, then the nodes
   * created and removed, in the order they were in each tree (a shadow root is a tree of its own), then the texts and
   * the attributes written.
   */
  readonly mismatches: readonly HydrationMismatch[];
  /**
   * The errors reported while the components hydrated (`reportError`: a constructor, an `onInit`, a content throwing),
   * which a page shows in the console without stopping.
   */
  readonly errors: readonly unknown[];
};
