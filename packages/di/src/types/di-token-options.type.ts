/**
 * The options of a `DIToken`.
 *
 * @template Value - The type of the value.
 */
export type DITokenOptions<Value> = {
  /**
   * Creates the value at the root when no provider gives the token: once per document, the first time it is injected.
   * It receives the document, and can call `inject()`.
   */
  readonly factory?: (document: Node) => Value;
};
