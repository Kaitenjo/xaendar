import type { MessageNode } from './message-node.type';

/**
 * A branch of the plural or select of a message, `one {…}`: a message of its own, which holds no other choice.
 */
export type MessageBranch = {
  /**
   * What selects the branch, as written: `=0`, a plural category (`one`) or the key of a select (`female`), or `other`.
   */
  readonly selector: string;
  /**
   * What the branch holds.
   */
  readonly nodes: readonly MessageNode[];
  /**
   * The column of its selector in the message, from 1.
   */
  readonly column: number;
};
