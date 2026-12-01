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
};
