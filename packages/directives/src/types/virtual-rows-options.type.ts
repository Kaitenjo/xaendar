/**
 * How `virtualRows` lays out the rows of a list.
 *
 * @template Item - The type of an item.
 */
export type VirtualRowsOptions<Item> = {
  /**
   * The height of a row in CSS pixels, the gap after it included: the exact one of every row, or, with `measure`, the one
   * expected of a row not shown yet.
   */
  size: number;
  /**
   * Whether the rows have different heights, measured as they are shown: `false` by default.
   */
  measure?: boolean;
  /**
   * What tells an item from the others when `measure` keeps its height, and when the items around the ones shown change:
   * the item itself by default. Give the key of the `track` of the `@for` when the items are replaced by new objects.
   */
  track?: (item: Item, index: number) => unknown;
  /**
   * How many rows are rendered above and below the ones in view, 5 by default: more of them leave less blank on a fast
   * scroll.
   */
  overscan?: number;
  /**
   * How many rows are rendered before the list is laid out, 20 by default: the ones the server writes.
   */
  initial?: number;
  /**
   * Gives the text of an item, as its row shows it: `@@typeahead` finds with it the rows not rendered too. Without it, it
   * searches only the rows rendered.
   */
  text?: (item: Item) => string;
};
