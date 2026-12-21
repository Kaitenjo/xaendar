/**
 * The head of the handler of an event: the name the handler starts with, which it is called on (`dialog` of
 * `dialog.showModal()`).
 */
export type HandlerHead = {
  /**
   * The name, as the code reads it.
   */
  readonly name: string;
  /**
   * The offset of the name in the handler, past the comments before it.
   */
  readonly start: number;
  /**
   * The offset after the name in the handler.
   */
  readonly end: number;
};
