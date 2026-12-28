/**
 * A part of a streamed page inserted in the `@await` of a component hydrated already, which adopts it.
 */
export type StreamPart = {
  /**
   * The node holding the block.
   */
  readonly parent: Node;
  /**
   * The anchor of the block, which the part is inserted before: `null` for the last block of its parent.
   */
  readonly anchor: Comment | null;
  /**
   * The nodes of the part, in order.
   */
  readonly nodes: readonly Node[];
};
