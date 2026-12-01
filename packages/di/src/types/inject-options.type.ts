/**
 * How a value is looked up.
 */
export type InjectOptions = {
  /**
   * Whether a token no provider gives is injected as `undefined`, instead of throwing.
   */
  readonly optional?: boolean;
  /**
   * Whether only the providers of the node the search starts from are looked at: neither the ones above it nor the
   * root.
   */
  readonly self?: boolean;
  /**
   * Whether the search starts from the parent of the node, passing over the providers of the node itself.
   */
  readonly skipSelf?: boolean;
  /**
   * Whether the values of the token given at every level the search reaches, the nodes then the root, are merged into
   * one array, the ancestors' first: an array element by element, any other value as one element. Always an array,
   * empty when no provider gives the token, which never throws. For a token of an array type only.
   */
  readonly merge?: boolean;
};
