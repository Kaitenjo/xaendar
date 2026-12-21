import type { ExtensionNode, ExtensionNodeContext } from '@xaendar/compiler';

/**
 * A node of an extension holding an offset of a template, with what the editor tells the extension about the place.
 */
export type ExtensionNodeAtOffset = {
  /**
   * The node.
   */
  readonly node: ExtensionNode;
  /**
   * Where the offset is in the node.
   */
  readonly context: ExtensionNodeContext;
};
