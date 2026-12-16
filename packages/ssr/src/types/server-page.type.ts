/**
 * What a page rendered on the server knows of its request and tells of its response, held by its document under the key
 * `Symbol.for('xaendar.page')` (see `PAGE`), so that the code of the page reads and writes it without depending on
 * `@xaendar/ssr`: `@xaendar/router` reads the URL and writes the status, the redirection, the title and its transfer
 * state there. `renderPage` creates it from its options and gives its response.
 */
export type ServerPage = {
  /**
   * The URL of the request, a path with its query (as `toSameOriginPath` gives it), `undefined` when the entry gives
   * none.
   */
  readonly url: string | undefined;
  /**
   * The path the application is served from, the one of the `<base href>` of its template, `/` by default.
   */
  readonly base: string;
  /**
   * The signal aborting the rendering, if any.
   */
  readonly signal: AbortSignal | undefined;
  /**
   * The status of the response, 200 when left `undefined`.
   */
  status?: number;
  /**
   * The URL a redirection goes to.
   */
  location?: string;
  /**
   * The title of the page.
   */
  title?: string;
  /**
   * Values the code of the page adds to the transfer state, by key: written with the ones of `RenderOptions.state`.
   */
  readonly state: Record<string, unknown>;
};
