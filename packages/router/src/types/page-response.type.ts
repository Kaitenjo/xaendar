/**
 * The response of the page a server renders, which a guard or a preload completes (see `GuardContext.response`): the
 * router writes it into the page once the URL is decided, whatever it shows, a redirect and an error page included.
 */
export type PageResponse = {
  /**
   * The status of the response, in place of the one the router gives the page (200, the `status` of its route, 403
   * for an URL refused, 404, 500 for an error page): `410` or `503` before throwing to an error page, `401` before
   * answering `false`. Never the one of a redirect, which its command or its route gives, nor over the one the entry
   * set; an error no error page shows rejects the rendering, which the server answers by itself.
   */
  status: number | undefined;
  /**
   * The headers of the response, over the ones of the routes shown: `set('cache-control', 'private')`,
   * `append('set-cookie', …)` once per cookie, `append('vary', 'Cookie')`: those two add to the ones of the routes and
   * of the entry, the fields of `Vary` united and each cookie kept. The other ones the entry set stay, and
   * `content-type` and `location`, which the server writes itself, are never sent from here. A page answering a request
   * with a cookie given here is of its visitor alone: a header letting a cache keep it, whoever gives it, is replaced by
   * `Cache-Control: no-store`.
   */
  readonly headers: Headers;
};
