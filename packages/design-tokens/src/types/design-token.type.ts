/**
 * A design token, as a list of them tells it.
 */
export type DesignToken = {
  /**
   * The name (`--app-accent`).
   */
  readonly name: string;
  /**
   * The value the page gives it, as written, the last one when it is declared again: the one of a theme when only themes
   * declare it.
   */
  readonly value: string;
  /**
   * What its comment says.
   */
  readonly description?: string;
};
