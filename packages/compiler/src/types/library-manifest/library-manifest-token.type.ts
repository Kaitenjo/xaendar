/**
 * A design token of a library, in its manifest: a custom property of CSS its `tokens.css` declares.
 */
export type LibraryManifestToken = {
  /**
   * The name (`--ui-accent`).
   */
  readonly name: string;
  /**
   * Its value, as the stylesheet writes it.
   */
  readonly value: string;
  /**
   * What its comment in the stylesheet says.
   */
  readonly description?: string;
};
