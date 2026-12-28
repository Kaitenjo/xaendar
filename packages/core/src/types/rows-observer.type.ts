/**
 * What `_observeRows` registers on the node holding the rows of a `@for`, told right before they change, while they are
 * still where the user sees them: `@@animation` measures them then, to animate the ones that move.
 */
export type _RowsObserver = {
  /**
   * Called right before the rows change.
   *
   * @param left - `true` when a node that waited to leave (see `onLeave`) is about to be removed, in a task of its own;
   *   `false` when a `@for` is about to destroy, create or move rows, in the queue of the effects.
   */
  rowsChange(left: boolean): void;
};
