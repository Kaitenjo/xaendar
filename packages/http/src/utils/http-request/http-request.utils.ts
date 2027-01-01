import { inject } from '@xaendar/di';
import { resource, type EffectOwner, type Resource } from '@xaendar/reactivity';
import { HttpError } from '../../models/http-error/http-error.model';
import { HTTP_SCOPE } from '../../tokens/http-scope.token';
import type { HttpRequest } from '../../types/http-request.type';
import type { HttpRequestOptions } from '../../types/http-request-options.type';
import type { HttpScope } from '../../types/http-scope.type';
import type { ServerPage } from '../../types/server-page.type';
import { DEV, HYDRATION, SERVER } from '../build-flags/build-flags.utils';
import { reportFailure } from '../report-failure/report-failure.utils';
import { prepareRequest, sameRequest, type PreparedRequest } from '../prepare-request/prepare-request.utils';
import { readError, readJson } from '../response/response.utils';
import { scopeOf } from '../scope/scope.utils';
import { send } from '../send/send.utils';
import { pageOf } from '../server-page/server-page.utils';

/**
 * Tells, for the requests loaded, whether the server may write their value into the page (see `Sent`): never for one that
 * failed, always, without an entry, when the resource asks for it. Filled on the server only.
 */
const TRANSFERABLE = /* @__PURE__ */ new WeakMap<PreparedRequest, () => boolean>();

/**
 * The key of `globalThis` under which `xd prerender` puts the array it reads after each page: the requests that failed,
 * whose error the page would show to everyone until the next build. Nothing is there on a server answering requests.
 */
const FAILED_REQUESTS = /* @__PURE__ */ Symbol.for('xaendar.failedRequests');

/**
 * Creates a resource loading a request (see `resource()` of `@xaendar/reactivity`): sent again whenever the signals
 * `source` reads give another request (another method, URL, query, headers, body or credentials), the previous one
 * aborted; `undefined` loads nothing. The value is the JSON of the response, or what `parse` reads; a status out of 200-299 is an
 * `HttpError`, in `error()`.
 *
 * The request is sent as the ones of the `HttpClient` of the document of the owner, through its interceptors. On the
 * server it is resolved against the origin of the site, carries the cookies of the request of the page as the browser
 * would send them (to the site, and with `credentials: 'include'` to the origins of `withForwardedCookies`, see
 * `HttpClient`), and its value is written into the page for the browser (see `transfer`), keyed by its method and
 * URL (with a digest of its credentials, headers and body when it gives some, and the `key` of the resource). A failure
 * there is written on the console, but for a status 4xx, the answer of an API that works.
 *
 * `reload()` asks the server whether the answer changed, whatever the HTTP cache holds (`cache: 'no-cache'`), unless the
 * request gives a `cache` of its own.
 *
 * @template Value - The type of the value, as the server answers it: nothing checks it but `parse`.
 * @param source - Gives the request, or the URL of a `GET`, `undefined` for none.
 * @param options - The owner, the default value, the reading of the response, the transfer.
 * @returns The resource.
 * @example
 * ```ts
 * @Property.required()
 * accessor userId!: InputSignal<string>;
 * readonly user = httpRequest<User>(() => `api/users/${pathSegment(this.userId())}`, { owner: this });
 * readonly results = httpRequest<Product[]>(() => ({ url: 'api/search', params: { q: this.query() } }), { owner: this, defaultValue: [] });
 * ```
 */
export function httpRequest<Value = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<Value> & { readonly defaultValue: NoInfer<Value> }): Resource<Value>;
/**
 * Creates a resource loading a request whose value is `undefined` while it has none (see the first overload).
 *
 * @template Value - The type of the value.
 * @param source - Gives the request, or the URL of a `GET`, `undefined` for none.
 * @param options - The owner, the reading of the response, the transfer.
 * @returns The resource.
 */
export function httpRequest<Value = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<Value>): Resource<Value | undefined>;
/**
 * Creates a resource loading a request (see the overloads).
 *
 * @template Value - The type of the value.
 * @param source - Gives the request.
 * @param options - The options.
 * @returns The resource.
 */
export function httpRequest<Value = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<Value>): Resource<Value | undefined> {
  const owner = options.owner;
  const parse = options.parse;
  const transfer = options.transfer;
  const defaultValue = options.defaultValue;
  const name = options.key;
  // A value `parse` reads is never the one another resource takes from the JSON of the same request
  const mark = name ?? (parse ? 'parsed' : undefined);
  let scope: HttpScope | undefined;
  let page: ServerPage | undefined;
  return resource<Value, PreparedRequest>(() => {
    const given = source();
    return given === undefined ? undefined : prepareRequest(given);
  }, async ({ params, abortSignal, reloading }) => {
    try {
      // In the browser read at each load, which costs less than what every resource would keep of it
      const http = SERVER ? scope ??= inject(nodeOf(owner), HTTP_SCOPE) : scopeOf(nodeOf(owner));
      if (SERVER) {
        page = pageOf(http.document);
      }

      return await send<Value>(http, params, abortSignal, async (response, transferable) => {
        if (SERVER && transferable && transfer !== true) {
          TRANSFERABLE.set(params, transferable);
        }

        if (!response.ok) {
          throw await readError(response);
        }

        if (parse) {
          return parse(response);
        }

        const value = await readJson(response);
        return (value === undefined ? defaultValue : value) as Value;
      }, { json: !parse, fresh: reloading, whole: true, reads: true });
    } catch (error) {
      if (SERVER) {
        TRANSFERABLE.set(params, () => false);
        // Aborted with its component, a request is no longer needed, unless the page itself was given up waiting for it
        if (page && (!abortSignal.aborted || page.signal?.aborted)) {
          reportFailure(page, params, error);
        }

        // An answer from 400 to 499 is of the page (no such product); an aborted request is of no page
        if (!abortSignal.aborted && !(error instanceof HttpError && error.status < 500)) {
          (globalThis as { [FAILED_REQUESTS]?: Array<{ readonly url: string, readonly error: unknown }> })[FAILED_REQUESTS]?.push({ url: params.url, error });
        }
      }

      throw error;
    }
  }, { owner, defaultValue, keepValue: options.keepValue, equals: sameRequest, stream: options.stream, key: HYDRATION && (transfer ?? (!parse || name !== undefined)) ? params => keyOf(params, mark, transfer) : undefined });
}

/**
 * Names the value of a request in the transfer state of the page.
 *
 * N.B. Deliberate: a digest of the credentials, the headers and the body in the key when the request gives some, as they
 * change the response. Keyed by its URL alone, a request the server wrote nothing for (one carrying credentials of the
 * user, one that failed) would take in the browser the value of another one for the same URL (`credentials: 'omit'`, other
 * headers, another query in a `POST`), a guest's for the user's. A digest, never the values: the key is written into the
 * page and the warnings of the server, and a header may hold a secret (an API key the server alone gives).
 *
 * @param request - The request loaded.
 * @param mark - What tells its value from the others read from the same request, `undefined` for its JSON.
 * @param transfer - The option of the resource: when it asks for the transfer, a body no key can name is told.
 * @returns `http:` with its method and URL, then `#` and the digest of its credentials, headers and body when it gives
 *   some, then the mark; `undefined` for a body that is not text, and for a request the server writes into no page.
 */
function keyOf(request: PreparedRequest, mark: string | undefined, transfer: boolean | undefined): string | undefined {
  const { method, url, credentials, headers, body } = request;
  if (body !== undefined && typeof body !== 'string') {
    if (SERVER && DEV && transfer) {
      console.warn(`@xaendar/http: the value of ${method} ${url} is not written into the page, and the browser loads it again: only a request whose body is text or JSON can be told from the others`);
    }

    return undefined;
  }

  if (SERVER && TRANSFERABLE.get(request)?.() === false) {
    return undefined;
  }

  let key = `http:${method} ${url}`;
  if (credentials !== undefined || headers.length > 0 || body !== undefined) {
    key += ` #${digest(JSON.stringify([credentials ?? null, headers, body]))}`;
  }

  return mark === undefined ? key : `${key} ${mark}`;
}

/**
 * Gives a digest of a text, the same on the server and in the browser, synchronously: 53 bits of the hash cyrb53, in
 * base 36. Not cryptographic: it tells requests apart and hides their headers from a reader of the page, where a
 * header guessed among few values could be found again.
 *
 * @param text - The text.
 * @returns The digest.
 */
function digest(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Gives the node whose document sends the requests of a resource.
 *
 * @param owner - The owner of the resource, `null` for none.
 * @returns The owner when it is a node (a component), the element of a directive, else the document of the browser.
 */
function nodeOf(owner: EffectOwner | null): Node {
  if (owner && 'nodeType' in owner) {
    return owner as unknown as Node;
  }

  const element = (owner as { readonly element?: Node } | null)?.element;
  return element ?? document;
}
