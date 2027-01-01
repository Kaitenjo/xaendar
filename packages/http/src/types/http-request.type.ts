/**
 * A value of the query of an {@link HttpRequest}: `null` and `undefined` leave the parameter out, an array repeats it.
 */
export type HttpQueryValue = string | number | boolean | null | undefined | readonly (string | number | boolean)[];

/**
 * What an {@link HttpRequest} sends: what `fetch` takes (a string, a `FormData`, a `URLSearchParams`, a `Blob`, a buffer,
 * a stream) as it is; any other object, an instance of a class included, an array, a number or a boolean as JSON (with
 * `Content-Type: application/json` unless the headers give one).
 *
 * To upload a file give the `File` itself, which works everywhere: the browsers send a stream only over HTTP/2 or later
 * (`xd start` without https and the generated `server.ts` speak HTTP/1.1), and Safari never does.
 *
 * N.B. Deliberate: not `object` alone, which takes what JSON writes as nothing or as `{}` too, told by a member no data
 * has: a function (a signal given in place of its value), a collection (a `Map`, a `Set`) and a promise.
 */
export type HttpBody = BodyInit | Readonly<Record<string, unknown>> | readonly unknown[] | object & { readonly [Symbol.hasInstance]?: never; readonly [Symbol.iterator]?: never; readonly then?: never } | number | boolean;

/**
 * A request of `httpRequest()` and of the `HttpClient`, described as data so that a resource compares it with the one it
 * loaded. A string is the URL of a `GET`.
 */
export type HttpRequest = {
  /**
   * The URL: relative ones are resolved against the `<base href>` of the page, on the server against the origin of the
   * site (see `withServerOrigin`).
   */
  readonly url: string;
  /**
   * The method, `GET` by default.
   */
  readonly method?: string;
  /**
   * Parameters added to the query of the URL, encoded. An object typed by an `interface`, to which TypeScript gives no
   * index signature, is spread: `{ ...filters }`; so are the headers.
   */
  readonly params?: Readonly<Record<string, HttpQueryValue>>;
  /**
   * The headers of the request. `Accept` is `application/json` where the answer is read as JSON (`HttpClient.json`, and
   * `httpRequest()` without `parse`) unless given here: an API with a type of its own (`application/vnd.api+json`) may need it.
   */
  readonly headers?: Readonly<Record<string, string>>;
  /**
   * What the request sends.
   */
  readonly body?: HttpBody;
  /**
   * Whether the browser sends its cookies, as for `fetch` (`same-origin` by default).
   */
  readonly credentials?: RequestCredentials;
  /**
   * How the request uses the HTTP cache of the browser, as for `fetch` (`default` by default; `no-cache` for a
   * `reload()`, which asks the server whether the answer changed). As `keepalive`, `priority` and `timeout`, it does not
   * change the answer: another one alone makes `httpRequest()` send nothing.
   */
  readonly cache?: RequestCache;
  /**
   * Whether the request goes on once the page is left, as for `fetch`: the last save, a measure. The browsers refuse a
   * body over 64 KB, all such requests together, and Chromium one that is a stream; the older ones ignore it.
   */
  readonly keepalive?: boolean;
  /**
   * How important the request is beside the others of the page, as for `fetch`: a hint the older browsers ignore.
   */
  readonly priority?: RequestPriority;
  /**
   * How many milliseconds to wait for the answer, none by default. Later the request is aborted and fails with a
   * `DOMException` named `TimeoutError`. The time covers what the interceptors wait for and the reading of the body,
   * but for `HttpClient.fetch`, which leaves the body to who reads it: there it ends when the response comes.
   */
  readonly timeout?: number;
};
