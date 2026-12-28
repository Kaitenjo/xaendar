/**
 * What the script of a part of a streamed page changed in the document, the detail of the event `_STREAM_EVENT`:
 * `undefined` when it changed nothing (the part holds only values, or the component it belongs to is hydrated already,
 * and adopts it itself).
 */
export type _StreamSwap = {
  /**
   * The marker opening the `@await` the part belongs to, which stays.
   */
  readonly marker: Comment;
  /**
   * The nodes of the `@loading` removed, in order.
   */
  readonly removed: readonly Node[];
  /**
   * The nodes inserted in their place, in order.
   */
  readonly added: readonly Node[];
};
