/**
 * A difference between the HTML of the server and the one the browser renders.
 */
export type MismatchView = {
  /**
   * The tag name of the component hydrating.
   */
  readonly host: string;
  /**
   * What differs.
   */
  readonly detail: string;
};
