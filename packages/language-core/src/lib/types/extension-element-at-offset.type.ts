import type { ElementNode, ExtensionElementContext } from '@xaendar/compiler';

/**
 * An element holding data of the extensions (`ElementNode.extensions`) that holds an offset of a template, with what the
 * editor tells the extensions about the place.
 */
export type ExtensionElementAtOffset = {
  /**
   * The element.
   */
  readonly element: ElementNode;
  /**
   * Where the offset is in the element.
   */
  readonly context: ExtensionElementContext;
};
