/**
 * Where `scrollTo` of a list of `virtualRows` brings a row.
 */
export type RowScrollOptions = {
  /**
   * The edge of the view the row is brought to: the top one by default (`start`). `nearest` scrolls as little as needed,
   * nothing when the row is in view already.
   */
  block?: 'start' | 'center' | 'end' | 'nearest';
  /**
   * How the view gets there: at once by default. A list with `measure` always jumps, since the heights of the rows on the
   * way are not known yet.
   */
  behavior?: ScrollBehavior;
};
