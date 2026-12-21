/**
 * A value of the query of an {@link HttpRequest}: `null` and `undefined` leave the parameter out, an array repeats it.
 */
export type HttpQueryValue = string | number | boolean | null | undefined | readonly (string | number | boolean)[];

/**
 * What an {@link HttpRequest} sends: a plain object, an array, a number or a boolean is sent as JSON (with
 * `Content-Type: application/json` unless the headers give one), anything `fetch` takes (a string, a `FormData`, a
 * `URLSearchParams`, a `Blob`…) as it is.
 */
export type HttpBody = BodyInit | Readonly<Record<string, unknown>> | readonly unknown[] | number | boolean;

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
   * Parameters added to the query of the URL, encoded.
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
