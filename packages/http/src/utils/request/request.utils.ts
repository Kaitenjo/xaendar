import type { HttpBody, HttpQueryValue, HttpRequest } from '../../types/http-request.type';

/**
 * A request made comparable: what `httpResource` keeps as the params of its resource and the `HttpClient` sends.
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
   * The method, the URL, the credentials, the headers and a body written as text, compared as one string (JSON, so
   * that no value runs into the next one).
   */
  readonly signature: string;
};

/**
 * The headers of a request giving none.
 */
const NO_HEADERS: readonly (readonly [string, string])[] = [];

/**
 * Prepares a request: a string is the URL of a `GET`.
 *
 * @param request - The request.
 * @returns The request prepared.
 */
export function prepareRequest(request: string | HttpRequest): PreparedRequest {
  if (typeof request === 'string') {
    return { method: 'GET', url: request, headers: NO_HEADERS, body: undefined, credentials: undefined, signature: JSON.stringify(['GET', request, undefined, NO_HEADERS, '']) };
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
  const { credentials } = request;
  const text = typeof body === 'string' ? body : '';
  return { method, url, headers, body, credentials, signature: JSON.stringify([method, url, credentials, headers, text]) };
}

/**
 * Tells whether two prepared requests are the same, so that a resource does not load the second one again.
 *
 * @param a - A request.
 * @param b - Another request.
 * @returns `true` when they send the same, a body that is not text being the same object.
 */
export function sameRequest(a: PreparedRequest, b: PreparedRequest): boolean {
  // Both bodies text, which the signature holds: an empty one and one that is not text both give it ''
  return a.signature === b.signature && (typeof a.body === 'string' && typeof b.body === 'string' || Object.is(a.body, b.body));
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
 * Tells whether a body is sent as JSON: a plain object, an array, a number or a boolean.
 *
 * @param body - The body.
 * @returns `true` for JSON.
 */
function isJsonBody(body: HttpBody | undefined): boolean {
  if (typeof body === 'number' || typeof body === 'boolean' || Array.isArray(body)) {
    return true;
  }

  if (typeof body !== 'object' || body === null) {
    return false;
  }

  const prototype = Object.getPrototypeOf(body);
  return prototype === Object.prototype || prototype === null;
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
