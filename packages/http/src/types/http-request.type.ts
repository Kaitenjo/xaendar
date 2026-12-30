/**
 * A value of the query of an {@link HttpRequest}: `null` and `undefined` leave the parameter out, an array repeats it.
 */
export type HttpQueryValue = string | number | boolean | null | undefined | readonly (string | number | boolean)[];

/**
 * What an {@link HttpRequest} sends: what `fetch` takes (a string, a `FormData`, a `URLSearchParams`, a `Blob`, a buffer,
 * a stream) as it is; any other object, an instance of a class included, an array, a number or a boolean as JSON (with
 * `Content-Type: application/json` unless the headers give one).
 *
 * N.B. Deliberate: not `object` alone, which takes a function too: a signal given in place of its value. A function is
 * told by the only member it has that no data has.
 */
export type HttpBody = BodyInit | Readonly<Record<string, unknown>> | object & { readonly [Symbol.hasInstance]?: never } | number | boolean;

/**
 * A request of `httpResource` and of the `HttpClient`, described as data so that a resource compares it with the one it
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
   * The headers of the request.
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
};
