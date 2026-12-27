/**
 * The options of `createRequestHandler`.
 */
export type RequestHandlerOptions = {
  /**
   * The absolute path of the folder `xd build` writes: `client`, `server` and, in a project with `i18n`, `i18n.json`.
   */
  readonly dist: string;
  /**
   * The HTML answered with a `500` when a page fails to render: the root component without content, which the browser renders.
   */
  readonly fallback: string;
};
