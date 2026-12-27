/**
 * What the `HttpClient` reads of the page `@xaendar/ssr` renders, which its document holds under
 * `Symbol.for('xaendar.page')`: written again here, structurally, since the package never depends on `@xaendar/ssr`.
 */
export type ServerPage = {
  /**
   * The URL of the page, when the entry of the server gives it: the one of a page `xd prerender` writes, which has no
   * request.
   */
  readonly url?: string | undefined;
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
   * The headers of the response, by name, as the entry of the server and the routes write them: the client adds the
   * cookies the API sets.
   */
  headers?: Record<string, string | string[]>;
  /**
   * Whether the response was given to the server of the project: a header written later reaches nobody.
   */
  readonly sent?: boolean;
  /**
   * Called once the page is written, before its headers are read: the client keeps there for its visitor a page holding
   * what is theirs alone (see `keepForVisitor`).
   */
  beforeSend?: () => void;
};
