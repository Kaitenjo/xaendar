import type { HeadLink, HeadMeta } from './page-head.type';

/**
 * What `@xaendar/ssr` gives the document of a page it renders under `Symbol.for('xaendar.page')`: the request the router
 * reads and the response it writes. Written again here, structurally, since the router never depends on
 * `@xaendar/ssr`: it must stay the `ServerPage` of `@xaendar/ssr`.
 */
export type ServerPage = {
  /**
   * The URL of the request, a path with its query, `undefined` when the entry of the server gives none.
   */
  readonly url: string | undefined;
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
   * The status of the response.
   */
  status?: number;
  /**
   * Headers of the response, by name.
   */
  headers?: Record<string, string | string[]>;
  /**
   * The URL a redirection goes to.
   */
  location?: string;
  /**
   * The title of the page.
   */
  title?: string;
  /**
   * The language of the page.
   */
  lang?: string;
  /**
   * The direction of the text of the page.
   */
  dir?: string;
  /**
   * The links of the head of the page.
   */
  links?: readonly HeadLink[];
  /**
   * The metas of the head of the page.
   */
  meta?: readonly HeadMeta[];
  /**
   * The structured data of the page (JSON-LD), one script of the head each.
   */
  jsonLd?: readonly unknown[];
  /**
   * Values added to the transfer state of the page, by key.
   */
  readonly state: Record<string, unknown>;
};
