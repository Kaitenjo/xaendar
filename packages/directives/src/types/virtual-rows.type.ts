import type { VirtualWindow } from '../models/virtual-window/virtual-window.model';
import type { RowScrollOptions } from './row-scroll-options.type';

/**
 * The rows of a long list to render, which `virtualRows` creates: called, it gives the items in view, for a `@for`, and
 * `@@virtualRows` makes them follow the scroll.
 *
 * @template Item - The type of an item.
 */
export type VirtualRows<Item> = {
  /**
   * Gives the items to render, the ones in view and a few around them, as a signal does.
   */
  (): readonly Item[];
  /**
   * Gives the index, among all the items, of the first one rendered, as a signal does: `rows.start() + $index` is the
   * one of a row.
   */
  readonly start: () => number;
  /**
   * Gives how many items the list has, as a signal does.
   */
  readonly total: () => number;
  /**
   * Scrolls to a row, rendered or not. Before the list is shown, it opens at that row.
   *
   * @param index - The index of the row among all the items.
   * @param options - Where the row is brought and how.
   */
  readonly scrollTo: (index: number, options?: RowScrollOptions) => void;
  /**
   * What `@@virtualRows` follows the scroll with.
   */
  readonly _window: VirtualWindow;
};
