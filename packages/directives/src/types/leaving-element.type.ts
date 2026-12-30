/**
 * An element leaving the DOM (see `playClasses`).
 */
export type LeavingElement = {
  /**
   * The element.
   */
  readonly element: Element;
  /**
   * The classes of its leave.
   */
  readonly classes: readonly string[];
};
