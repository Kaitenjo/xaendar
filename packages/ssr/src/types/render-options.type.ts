/**
 * The options of `renderPage` and `renderToString`.
 */
export type RenderOptions = {
  /**
   * The URL of the request, a path with its query, as `toSameOriginPath` of `@xaendar/common` gives it: the code of the
   * page reads it from its document (see `ServerPage`), as `@xaendar/router` does to render the route of the request.
   * Without it, the router renders no route.
   */
  readonly url?: string;
  /**
   * The path the application is served from, the one of the `<base href>` of its template (`/shop/`), `/` by default:
   * the router reads the paths of the routes from it, as it does in the browser, where it reads the `<base href>`. It
   * must be that one, not the `base` of Vite, which the router does not read in the browser.
   */
  readonly base?: string;
  /**
   * The request the page answers, as a `Request` of the Fetch API: the guards and the preloads of `@xaendar/router`
   * receive it (`request` of their context), for its cookies and its headers. The page keeps it for its rendering only.
   */
  readonly request?: Request;
  /**
   * The transfer state of the page: values the server gives the browser, by key, such as the data the entry fetched to
   * render the page, so that the browser starts from them without fetching them again. The components read them with
   * `getTransferState(key)` on both sides. They are written into the page as JSON, which carries `undefined`, `NaN`,
   * `±Infinity`, a `bigint`, a `Date`, a `Map` and a `Set` too. The key `xaendar.resource` is reserved: the values of the
   * resources holding a `key` go under it, in a second script.
   */
  readonly state?: Readonly<Record<string, unknown>>;
  /**
   * The nonce of the `Content-Security-Policy` of the response, written on the script of the event contract and on the
   * `<style>` elements, the stylesheets of the components and the inline styles of the elements, which a strict policy
   * would block as any inline script and style. It must be a new one for each response, the same of the header.
   */
  readonly nonce?: string;
  /**
   * The signal aborting the rendering, such as `AbortSignal.timeout(ms)` or the one of the request: once it aborts, the
   * promise of `renderPage` or `renderToString` rejects with its reason, so that a part of the page never settling (a request without a
   * timeout) holds neither the response nor the page. Aborted before the call, no code of the components runs. What the
   * page awaits is not cancelled: give the same signal to the requests the entry and the components make. Once they
   * settle, the parts of the page that waited for them render nothing: no code of their components runs.
   */
  readonly signal?: AbortSignal;
};
