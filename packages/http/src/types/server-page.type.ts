/**
 * What the `HttpClient` reads of the page `@xaendar/ssr` renders, which its document holds under
 * `Symbol.for('xaendar.page')`: written again here, structurally, since the package never depends on `@xaendar/ssr`.
 */
export type ServerPage = {
  /**
   * The path the application is served from, the one of its `<base href>`.
   */
  readonly base: string;
  /**
   * The signal aborting the rendering, if any.
   */
  readonly signal: AbortSignal | undefined;
  /**
   * The request the page answers, when the entry of the server gives it.
   */
  readonly request?: Request;
  /**
   * The headers of the response, by name, as the entry of the server and the routes write them.
   */
  readonly headers?: Readonly<Record<string, string | readonly string[]>>;
};
