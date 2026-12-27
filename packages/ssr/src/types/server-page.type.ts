import type { PageLink, PageMeta } from '@xaendar/common';
import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * What a page rendered on the server knows of its request and tells of its response, held by its document under the key
 * `Symbol.for('xaendar.page')` (see `PAGE`), so that the code of the page reads and writes it without depending on
 * `@xaendar/ssr`: `@xaendar/http` reads the request and adds the cookies its API sets, `@xaendar/router` reads the URL
 * and writes the status, the redirection, the title, the language, the links and metas of the head and its transfer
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
   * The request the page answers, when the entry gives it (`RenderOptions.request`).
   */
  readonly request?: Request;
  /**
   * Headers of the response, by name (`Cache-Control`, `X-Robots-Tag`): `@xaendar/router` adds the ones of the routes
   * shown and the ones its guards give the response (each `Set-Cookie` a value of an array), and the server answering
   * the page sends them.
   */
  headers?: Record<string, string | string[]>;
  /**
   * Whether the page was given to the server answering it, with its headers: one written later, by a part of a streamed
   * page, reaches nobody.
   */
  sent?: boolean;
  /**
   * Called once the page is written, before its headers are read: the last word on them of the code of the page
   * (`@xaendar/http` takes back the `Cache-Control` of a route from a page holding what is of its visitor alone).
   */
  beforeSend?: NoArgsVoidFunction;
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
   * The language of the page, written as the `lang` of the `<html>` of the template.
   */
  lang?: string;
  /**
   * The direction of the text of the page, written as the `dir` of the `<html>` of the template.
   */
  dir?: string;
  /**
   * The links of the head of the page, replacing the ones of the template with the same `rel` and `hreflang`.
   */
  links?: readonly PageLink[];
  /**
   * The metas of the head of the page, replacing the ones of the template with the same `name` or `property`.
   */
  meta?: readonly PageMeta[];
  /**
   * The structured data of the page (JSON-LD), one script of the head each.
   */
  jsonLd?: readonly unknown[];
  /**
   * Values the code of the page adds to the transfer state, by key: written with the ones of `RenderOptions.state`.
   */
  readonly state: Record<string, unknown>;
};
