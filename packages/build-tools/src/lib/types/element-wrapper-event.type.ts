/**
 * An event of an element, as its wrappers for the frameworks give it.
 */
export type ElementWrapperEvent = {
  /**
   * The name of the event.
   */
  readonly name: string;
  /**
   * Its description and deprecation, as the text of a JSDoc, empty when it has none.
   */
  readonly doc: string;
};
