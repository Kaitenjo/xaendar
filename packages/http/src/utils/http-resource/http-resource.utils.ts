import { resource, type Resource, type ResourceOwner } from '@xaendar/core/signals';
import { inject } from '@xaendar/di';
import { HttpClient, SEND } from '../../models/http-client/http-client.model';
import { HttpError } from '../../models/http-error/http-error.model';
import type { HttpRequest } from '../../types/http-request.type';
import type { HttpResourceOptions } from '../../types/http-resource-options.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { prepareRequest, sameRequest, type PreparedRequest } from '../request/request.utils';
import { readJson } from '../response/response.utils';

/**
 * The requests whose value the server writes into no page: the ones carrying credentials of the user, unless the
 * resource asks for it, and the ones that failed. Filled on the server only.
 */
const UNTRANSFERABLE = /* @__PURE__ */ new WeakSet<PreparedRequest>();

/**
 * Creates a resource loading a request (see `resource()` of `@xaendar/core/signals`): sent again whenever the signals
 * `request` reads give another request (another method, URL, query, headers or body), the previous one aborted;
 * `undefined` loads nothing. The value is the JSON of the response, or what `parse` reads; a status out of 200-299 is an
 * `HttpError`, in `error()`.
 *
 * The request goes through the `HttpClient` of the document of the owner, its interceptors included. On the server it
 * is resolved against the origin of the site, carries the cookies of the request of the page to that origin only, and
 * the value of a `GET` is written into the page for the browser (see `transfer`), keyed by its method and URL (with
 * its credentials and headers when it gives some).
 *
 * @template Value - The type of the value, as the server answers it: nothing checks it but `parse`.
 * @param request - Gives the request, or the URL of a `GET`, `undefined` for none.
 * @param options - The owner, the default value, the reading of the response, the transfer.
 * @returns The resource.
 * @example
 * ```ts
 * readonly userId = input.required<string>();
 * readonly user = httpResource<User>(() => `api/users/${this.userId()}`, { owner: this });
 * readonly results = httpResource<Product[]>(() => ({ url: 'api/search', params: { q: this.query() } }), { owner: this, defaultValue: [] });
 * ```
 */
export function httpResource<Value = unknown>(request: () => string | HttpRequest | undefined, options: HttpResourceOptions<Value> & { readonly defaultValue: NoInfer<Value> }): Resource<Value>;
/**
 * Creates a resource loading a request whose value is `undefined` while it has none (see the first overload).
 *
 * @template Value - The type of the value.
 * @param request - Gives the request, or the URL of a `GET`, `undefined` for none.
 * @param options - The owner, the reading of the response, the transfer.
 * @returns The resource.
 */
export function httpResource<Value = unknown>(request: () => string | HttpRequest | undefined, options?: HttpResourceOptions<Value>): Resource<Value | undefined>;
/**
 * Creates a resource loading a request (see the overloads).
 *
 * @template Value - The type of the value.
 * @param request - Gives the request.
 * @param options - The options.
 * @returns The resource.
 */
export function httpResource<Value = unknown>(request: () => string | HttpRequest | undefined, options?: HttpResourceOptions<Value>): Resource<Value | undefined> {
  const owner = options?.owner;
  const parse = options?.parse;
  const transfer = options?.transfer;
  let client: HttpClient | undefined;
  return resource<Value, PreparedRequest>(() => {
    const given = request();
    return given === undefined ? undefined : prepareRequest(given);
  }, async ({ params, abortSignal }) => {
    try {
      client ??= inject(nodeOf(owner), HttpClient);
      const { response, credentialed } = await client[SEND](params, abortSignal);
      if (SERVER && credentialed && transfer !== true) {
        UNTRANSFERABLE.add(params);
      }

      if (!response.ok) {
        throw new HttpError(response);
      }

      return await (parse ? parse(response) : readJson(response) as Promise<Value>);
    } catch (error) {
      if (SERVER) {
        UNTRANSFERABLE.add(params);
      }

      throw error;
    }
  }, { owner, defaultValue: options?.defaultValue, equals: sameRequest, key: (transfer ?? !parse) ? keyOf : undefined });
}

/**
 * Names the value of a request in the transfer state of the page.
 *
 * N.B. Deliberate: the credentials and the headers in the key when the request gives some, as they change the
 * response. Keyed by its URL alone, a request the server wrote nothing for (one carrying the cookie of the user, one
 * that failed) would take in the browser the value of another one for the same URL (`credentials: 'omit'`, other
 * headers), a guest's for the user's.
 *
 * @param request - The request loaded.
 * @returns `http:` with its method and URL for a `GET`, then its credentials and headers when it gives some;
 *   `undefined` for any other method and for a request the server writes into no page.
 */
function keyOf(request: PreparedRequest): string | undefined {
  if (request.method !== 'GET' || UNTRANSFERABLE.has(request)) {
    return undefined;
  }

  const { credentials, headers } = request;
  const key = `http:GET ${request.url}`;
  return credentials === undefined && headers.length === 0 ? key : `${key} ${JSON.stringify([credentials ?? null, headers])}`;
}

/**
 * Gives the node whose document's `HttpClient` a resource uses.
 *
 * @param owner - The owner of the resource.
 * @returns The owner when it is a node (a component), the element of a directive, else the document of the browser.
 */
function nodeOf(owner: ResourceOwner | undefined): Node {
  if (owner && 'nodeType' in owner) {
    return owner as unknown as Node;
  }

  const element = (owner as { readonly element?: Node } | undefined)?.element;
  return element ?? document;
}
