import type { RowScrollOptions } from './row-scroll-options.type';

/**
 * What scrolls to a row of a list: the element `@@virtualRows` is applied to.
 */
export type RowScroller = {
  /**
   * Scrolls to a row.
   *
   * @param index - The index of the row among all the items.
   * @param options - Where the row is brought and how.
   */
  scrollTo(index: number, options: RowScrollOptions): void;
};
