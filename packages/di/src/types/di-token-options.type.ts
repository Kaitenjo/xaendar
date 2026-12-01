/**
 * The options of a `DIToken`: `multi: true` is required for a multiple token, whose type is an array.
 *
 * @template Value - The type of the value.
 * @template Multi - Whether the token is multiple.
 */
export type DITokenOptions<Value, Multi extends boolean = false> = {
  /**
   * Creates the value at the root when no provider gives the token: once per document, the first time it is injected.
   * It receives the document, and can call `inject()`. For a multiple token, the whole array.
   */
  readonly factory?: (document: Node) => Value;
} & (Multi extends true ? Value extends readonly unknown[] ? {
  /**
   * Whether each provider of the token gives one element of the array the token injects.
   */
  readonly multi: true;
} : never : {
  /**
   * Left out, or `false`: each provider gives the whole value.
   */
  readonly multi?: false;
});
