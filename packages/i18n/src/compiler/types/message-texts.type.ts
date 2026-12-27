import type { MessageNode } from './message-node.type';

/**
 * A message as the texts around and inside its elements (see `splitMessageTexts`).
 */
export type MessageTexts = {
  /**
   * The tags of its elements, in the order they are written: `<1>`, `<2>`, `</2>`, `</1>`. Two languages with the same tags write
   * the same elements in the same places.
   */
  readonly tags: readonly string[];
  /**
   * The texts and the placeholders before each tag, and after the last one: one more than the tags, empty where nothing is
   * written.
   */
  readonly texts: ReadonlyArray<readonly MessageNode[]>;
};
