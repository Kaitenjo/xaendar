import type { EmittedNode } from './emitted-node.type';

/**
 * The track expression of a `@for` resolved into the function the generators write (see `resolveTrack`).
 */
export type ResolvedTrack = Omit<EmittedNode, 'segments'> & {
  /**
   * The parameters of the function, separated by commas: the context of the `@for`, the item, then the implicit
   * variables.
   */
  parameters: string;
};
