import type { EffectOwner } from '@xaendar/reactivity';

/**
 * The options of `httpRequest()`.
 *
 * @template Value - The type of the value.
 */
export type HttpRequestOptions<Value> = {
  /**
   * The component or the directive the resource belongs to (`this` in a field initializer), as for `resource()`: it
   * loads once the owner is connected, as a request of its document, and the server waits for it before
   * writing the component. `null` is for a resource living as long as the application (the one of a store module): it loads
   * at once, in the browser only, as a request of `document`, and nothing stops it but `[Symbol.dispose]()`.
   */
  readonly owner: EffectOwner | null;
  /**
   * The value while the resource has none, as for `resource()`, and the one an empty body gives (a `204`) without
   * `parse`. A `null` the API answers stays `null`.
   */
  readonly defaultValue?: NoInfer<Value>;
  /**
   * Whether the resource keeps its value while another request loads, as for `resource()`: the results of a search, or the
   * page of a list, stay until the next ones take their place. By default `false`.
   */
  readonly keepValue?: boolean;
  /**
   * Reads the value from a response whose status is in 200-299 (a status out of it is an `HttpError`): JSON by default,
   * an empty body giving the `defaultValue`. Give it to read text, a `Blob`, or to check the JSON (a schema). The request
   * then asks for no type: one checking a JSON gives `headers: { Accept: 'application/json' }` when its API answers in
   * more than one.
   */
  readonly parse?: (response: Response) => Value | PromiseLike<Value>;
  /**
   * Whether the value the server loaded is written into the page for the browser, which then does not load it again while
   * the component hydrates, whatever the method: a `POST` whose body is a query is told from the others by that body, when
   * it is text or JSON (a `FormData`, a `Blob`, a stream are never written). By default `true` without `parse`, `false`
   * with one unless a `key` is given (its value may be what the page cannot carry: a `Blob`, an instance of a class). The
   * whole value is written, the fields the template does not show included, for the visitor whose cookies the request
   * carried too: give `false` to keep it out of the page.
   *
   * By default nothing is written for a request carrying the cookies of the page when the `Cache-Control` of the page
   * lets a cache give it to others (neither `private` nor `no-store`), for an answer depending on the cookies (`Vary:
   * Cookie`, `Cache-Control: private` or `no-store`) when the server cannot know the ones of the visitor (a page `xd
   * prerender` writes, one a cache may give to others, one a link of another site opens), for one depending on the
   * language (`Vary: Accept-Language`) when its request had not the one of the visitor (a page `xd prerender` writes, one
   * a cache may give to others, a request to an origin that is neither the site's nor one of `withForwardedCookies()`),
   * for one setting a cookie the page cannot give the browser (a page `xd prerender` writes, one a cache may give to
   * others, one already sent with `stream`), for one with credentials of its own (an `Authorization` or a `Cookie`
   * header, an interceptor's too), nor for one the browser may send cookies the server could not (`credentials:
   * 'include'`; with a cookie on the page, one to another origin than the server's, not `omit`, when the server does not
   * know the origin the browser loads the page from: no `ssr.origin`): `true`, given explicitly, writes them. Never for a
   * request that failed, which the browser loads again. The server sees only the credentials it holds: a token only the
   * browser has (in its storage), which an interceptor adds there alone, leaves the request of the server a guest's,
   * whose value the browser adopts; give such a resource `false`.
   */
  readonly transfer?: boolean;
  /**
   * Names the value among the ones other resources of the page read from the same request with another `parse`: each
   * needs a name of its own, or the server writes none of them and the browser loads them again. It follows the request
   * in the key of the transfer state, which holds the URL already: a constant is enough. Given with `parse`, the value
   * is transferred as one without `parse` is.
   */
  readonly key?: string;
  /**
   * Whether a page `renderToStream` of `@xaendar/ssr` renders is sent without waiting for the response, as for
   * `resource()`: the `@await` listing the resource shows its `@loading`, then its content, which follows the page. Only
   * for a request whose value is transferred (see `transfer`): the browser loads again a value the server does not write.
   */
  readonly stream?: boolean;
};
