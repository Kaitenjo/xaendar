import type { HttpBody, HttpQueryValue, HttpRequest } from '../../types/http-request.type';

/**
 * A request made comparable: what `httpRequest()` keeps as the params of its resource and the `HttpClient` sends.
 */
export type PreparedRequest = {
  /**
   * The method, in capitals.
   */
  readonly method: string;
  /**
   * The URL as written, with the parameters of the query added.
   */
  readonly url: string;
  /**
   * The headers, names in lower case, sorted by name.
   */
  readonly headers: readonly (readonly [name: string, value: string])[];
  /**
   * The body, a JSON body already written as text, `undefined` without one.
   */
  readonly body: BodyInit | undefined;
  /**
   * Whether the browser sends its cookies.
   */
  readonly credentials: RequestCredentials | undefined;
  /**
   * How it uses the HTTP cache. As what follows, no part of what tells two requests apart.
   */
  readonly cache?: RequestCache | undefined;
  /**
   * Whether it goes on once the page is left.
   */
  readonly keepalive?: boolean | undefined;
  /**
   * How important it is.
   */
  readonly priority?: RequestPriority | undefined;
  /**
   * How many milliseconds to wait for the answer.
   */
  readonly timeout?: number | undefined;
};

/**
 * The headers of a request giving none.
 */
const NO_HEADERS: readonly (readonly [string, string])[] = [];

/**
 * The tags of the objects `fetch` takes as a body, but for the views of a buffer.
 */
const NATIVE_BODY = /(Blob|File|FormData|URLSearchParams|ArrayBuffer|ReadableStream)]$/;

/**
 * Prepares a request: a string is the URL of a `GET`.
 *
 * @param request - The request.
 * @returns The request prepared.
 */
export function prepareRequest(request: string | HttpRequest): PreparedRequest {
  if (typeof request === 'string') {
    return { method: 'GET', url: request, headers: NO_HEADERS, body: undefined, credentials: undefined };
  }

  const method = request.method?.toUpperCase() ?? 'GET';
  const url = withQuery(request.url, request.params);
  const given = request.headers;
  const headers: (readonly [string, string])[] = [];
  let typed = false;
  for (const name in given) {
    const lower = name.toLowerCase();
    typed ||= lower === 'content-type';
    headers.push([lower, given[name]]);
  }

  let body: BodyInit | undefined;
  if (isJsonBody(request.body)) {
    body = JSON.stringify(request.body);
    if (!typed) {
      headers.push(['content-type', 'application/json']);
    }
  } else {
    body = request.body as BodyInit | undefined;
  }

  headers.sort(byName);
  const { credentials, cache, keepalive, priority, timeout } = request;
  return { method, url, headers, body, credentials, cache, keepalive, priority, timeout };
}

/**
 * Tells whether two prepared requests are the same, so that a resource does not load the second one again.
 *
 * @param a - A request.
 * @param b - Another request.
 * @returns `true` when they send the same, a body that is not text being the same object, whatever the options that do not
 *   change the answer (`cache`, `keepalive`, `priority`, `timeout`).
 */
export function sameRequest(a: PreparedRequest, b: PreparedRequest): boolean {
  return a.url === b.url && a.body === b.body && a.method === b.method && a.credentials === b.credentials && sameHeaders(a.headers, b.headers);
}

/**
 * Tells whether two requests give the same headers.
 *
 * @param a - The headers of a request, sorted by name.
 * @param b - The headers of another request, sorted by name.
 * @returns `true` when their names and values are the same.
 */
function sameHeaders(a: PreparedRequest['headers'], b: PreparedRequest['headers']): boolean {
  return a.length === b.length && a.every(([name, value], i) => name === b[i][0] && value === b[i][1]);
}

/**
 * Orders headers by name.
 *
 * @param a - A header.
 * @param b - Another header.
 * @returns A negative number when `a` comes first.
 */
function byName(a: readonly [string, string], b: readonly [string, string]): number {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

/**
 * Tells whether a body is sent as JSON: a number, a boolean, and any object `fetch` does not take, which it would send
 * as the text `[object Object]`.
 *
 * N.B. The tag tells the objects of another window (an `<iframe>`) too; the `Blob` and the `FormData` of a DOM for the
 * tests (happy-dom) have none.
 *
 * @param body - The body.
 * @returns `true` for JSON.
 */
function isJsonBody(body: HttpBody | undefined): boolean {
  if (typeof body !== 'object' || body === null) {
    return typeof body === 'number' || typeof body === 'boolean';
  }

  return !(ArrayBuffer.isView(body) || body instanceof Blob || body instanceof FormData || NATIVE_BODY.test(Object.prototype.toString.call(body)));
}

/**
 * Adds parameters to the query of a URL, before its fragment.
 *
 * @param url - The URL.
 * @param params - The parameters: `null` and `undefined` left out, an array repeated.
 * @returns The URL.
 */
function withQuery(url: string, params: Readonly<Record<string, HttpQueryValue>> | undefined): string {
  if (!params) {
    return url;
  }

  const query = new URLSearchParams();
  for (const name in params) {
    const value = params[name];
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        query.append(name, String(value[i]));
      }
    } else if (value !== null && value !== undefined) {
      query.append(name, String(value));
    }
  }

  const text = query.toString();
  if (text === '') {
    return url;
  }

  const hash = url.indexOf('#');
  const path = hash < 0 ? url : url.slice(0, hash);
  const separator = !path.includes('?') ? '?' : path.endsWith('?') || path.endsWith('&') ? '' : '&';
  return `${path}${separator}${text}${hash < 0 ? '' : url.slice(hash)}`;
}
