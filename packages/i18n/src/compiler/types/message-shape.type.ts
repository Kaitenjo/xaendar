/**
 * What a message, or an element of it, may hold directly in some language: the union of what its source and its translations
 * write there, each branch of a plural or a select included (see `mergeMessageShape`).
 */
export type MessageShape = {
  /**
   * The names of the placeholders of the interpolations.
   */
  readonly names: Set<string>;
  /**
   * The elements, by number, each with what it may hold in its turn.
   */
  readonly elements: Map<string, MessageShape>;
};
