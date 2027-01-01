# `@xaendar/http`

HTTP for Xaendar: `httpRequest()`, a `resource()` fetching a request, and `HttpClient`, with interceptors given through `@xaendar/di`. A browser package, peer of `@xaendar/di` and `@xaendar/reactivity`: it needs no Xaendar component. `xd add http`.

### httpRequest (function)

```ts
httpRequest<V = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<V> & { defaultValue: V }): Resource<V>
httpRequest<V = unknown>(source: () => string | HttpRequest | undefined, options: HttpRequestOptions<V>): Resource<V | undefined>
```

```ts
import { httpRequest, pathSegment } from '@xaendar/http';

export class UserCardComponent extends CustomElement {
  @Property.required() public accessor userId!: InputSignal<string>;
  public readonly query = signal('');

  public readonly user = httpRequest<User>(() => `api/users/${pathSegment(this.userId())}`, { owner: this });
  public readonly results = httpRequest<Product[]>(() => this.query() ? { url: 'api/search', params: { q: this.query() } } : undefined, { owner: this, defaultValue: [] });
  public readonly notes = httpRequest(() => 'notes.txt', { owner: this, parse: response => response.text() });
}
```

A text in the path of a URL goes through `pathSegment()` (or in `params`): the parameters of a route and of the query are decoded and written by whoever made the link, so `../admin` would reach another address of the API with the cookies of the user, and so would `..`, which `encodeURIComponent()` leaves as it is.

```html
@await (user) {
  <h2>{ user().name }</h2>
} @loading {
  <p>Loading…</p>
} @error (error) {
  <p>{ error instanceof Error ? error.message : 'Not available' }</p>
}
```

The `httpResource` of Angular: a `resource()` (see [signals.md](signals.md)) whose params are the request. `source` runs tracked; another request (method, URL, query, headers, body or `credentials`) is sent again, the previous one aborted; an equal one is not (a body that is not text, a `FormData`, compared by identity); `undefined` loads nothing (`idle`). `reload()` sends `cache: 'no-cache'`, so the server is asked even for an answer the HTTP cache holds, unless the request gives a `cache` (`'default'` for the cache). The value is the JSON of the response (an empty body gives the `defaultValue`, else `undefined`), or what `parse` reads; a status out of 200-299 is an `HttpError` in `error()`, before `parse` runs. Nothing checks the type `V` but `parse`. The request is sent as the ones of the `HttpClient` of the owner's document, through the same interceptors (a fake `HttpClient` given to the root does not answer it: fake the server with an interceptor). Recognized as a signal member by the template compiler (`@xaendar/http` is a signal module), so `@if (user())` narrows and `@await (user)` lists it.

Options (`HttpRequestOptions<V>`):
- `owner` (required: `this` in a field initializer): as for `resource()`. The server waits for it before writing the component. With `null`, for a resource living as long as the application only, it loads at once with the client of `document`, in the browser only (on the server it stays `idle`).
- `defaultValue`: the value while it has none, and for an empty body (`204`) without `parse`; a `null` of the API stays `null`.
- `keepValue` (`boolean`): keeps the value while another request loads (`reloading`), as for `resource()`: a paged list, a search.
- `parse` (`(response: Response) => V | PromiseLike<V>`): reads text, a `Blob`, or checks the JSON with a schema. The request then sends no `Accept` of its own: give `headers: { Accept: 'application/json' }` to an API answering in more than one type.
- `transfer` (`boolean`): whether the value the server loaded is written into the page under `http:<METHOD> <url as written, query included>` (followed by `#` and a digest of its `credentials`, headers and body when it gives some, which change the response: never their values, which may be secrets; then by its `key`, or `parsed` for a value `parse` reads), so the browser does not load it again while the component hydrates. Default `true` without `parse`, `false` with one unless a `key` is given (its value may be what the page cannot carry: a `Blob`, an instance of a class). The whole value is written, the fields the template does not show included, for a request carrying the user's cookies too: `transfer: false` keeps it out of the page. Any method: a `POST` whose body is a query (GraphQL, a search) is told from the others by its body, text or JSON; never with another body (`FormData`, `Blob`, a stream; `transfer: true` warns in development), nor for a request that failed (the browser loads it again). Unless `transfer: true` is given explicitly, nor for a request the page's cookies would go with when the page's `Cache-Control` says neither `private` nor `no-store` (a cache may give it to others: the server sends the request without them, the page showing a guest's answer; `credentials: 'omit'` for an answer that is the same for everyone, which is written; `server.ts` sends `private, no-cache` unless the route gives its own), nor for an answer depending on the cookies (`Vary: Cookie`, `Cache-Control: private` or `no-store`) when the server cannot know the visitor's (a page `xd prerender` writes, one a cache may share, one opened by a link of another site: `Sec-Fetch-Site: cross-site`, no `SameSite=Strict` cookies), so an API whose answer depends on the session must say so, or the resource needs `transfer: false` in such pages, nor for one with `Vary: Accept-Language` whose request had not the visitor's (a prerendered or shared page, an origin that is neither the site's nor one of `withForwardedCookies()`), nor for one setting a cookie the page cannot give the browser (prerendered, shared, or already sent with `stream: true`), nor for one with an `Authorization` or `Cookie` header of its own (an interceptor's too), nor for one the browser may send cookies the server could not give (`credentials: 'include'`; with a cookie on the page, a request to an origin other than the server's, not `omit`, when no `ssr.origin` tells the server where the browser loads the page from); when an interceptor calls `next` more than once, each request it sent counts, and one answering without `next` (a cache) is under the same rules, for the request it receives. The server sees only the credentials it holds: a token only the browser has (storage), which an interceptor adds there alone, leaves the server's request a guest's, whose value the browser adopts: give such a resource `transfer: false`.
- `key` (`string`): names the value among the ones other resources of the page read from the same request with another `parse` (`key: 'count'`); two `parse` without a `key` each are not transferred, with a warning. It follows the request in the key of the transfer state: a constant is enough, no URL in it.
- `stream` (`boolean`): as for `resource()`, a page of `renderToStream()` does not wait for the response, whose `@await` follows the page. Only for a value that is transferred: one with `parse` and neither `key` nor `transfer: true` is waited for, and the browser sends again a request whose value is not written. Never for a request whose answer sets a cookie: the page's headers have left, the cookie is lost (a warning in development).

### HttpRequest (type)

```ts
type HttpRequest = { url: string; method?: string; params?: Record<string, HttpQueryValue>; headers?: Record<string, string>; body?: HttpBody; credentials?: RequestCredentials; cache?: RequestCache; keepalive?: boolean; priority?: RequestPriority; timeout?: number };
type HttpQueryValue = string | number | boolean | null | undefined | readonly (string | number | boolean)[];
type HttpBody = BodyInit | Record<string, unknown> | readonly unknown[] | object & { readonly [Symbol.hasInstance]?: never; readonly [Symbol.iterator]?: never; readonly then?: never } | number | boolean;
```

A request described as data (a string is the URL of a `GET`). `method` defaults to `GET`. `Accept: application/json` is sent where the answer is read as JSON (`json()`, `httpRequest()` without `parse`), unless `headers` give one (`application/vnd.api+json`). `params` are appended to the query, encoded, before the fragment: `null`/`undefined` left out, an array repeated. An object typed by an `interface` is no `Record`: spread it, `params: { ...filters }` (`headers` too). `body`: what `fetch` takes (a string, `FormData`, `URLSearchParams`, `Blob`, buffer, stream) is sent as it is (upload a file by giving the `File` itself: a stream needs HTTP/2 or later between the browser and the first server, while `xd start` without https and the generated `server.ts` speak HTTP/1.1, and Safari never sends one); any other object (an `interface`, an instance of a class), array, number or boolean as JSON with `Content-Type: application/json` unless `headers` give one. `cache`, `keepalive` (the last save of a page being left: a body up to 64 KB, no stream) and `priority` are the ones of `fetch`; `timeout` (milliseconds, none by default) makes the request fail with a `DOMException` named `TimeoutError` in every browser, interceptors and reading of the body included (for `HttpClient.fetch` until the response): on the server a slow API holds the page no longer, and the browser asks again. They are no part of what tells two requests apart: another one alone sends nothing. A signal is given by its value (`body: this.order()`), a collection as an array or an object (`[...ids]`, `Object.fromEntries(map)`), a promise awaited: the types refuse a function, a `Map`, a `Set` and a promise. Relative URLs are resolved against the `<base href>` of the page (on the server, see Server).

### HttpClient (class)

```ts
class HttpClient {
  fetch(request: string | HttpRequest, signal?: AbortSignal): Promise<Response>;
  json<V = unknown>(request: string | HttpRequest, signal?: AbortSignal): Promise<V>;
  text(request: string | HttpRequest, signal?: AbortSignal): Promise<string>;
}
```

```ts
@ProvideIn('root')
export class CartService {
  private readonly _http = inject(HttpClient);

  public add(id: string): Promise<CartLine> {
    return this._http.json<CartLine>({ url: 'api/cart', method: 'POST', body: { id } });
  }
}
```

One per document, created by the root the first time it is injected, without any provider (`inject(HttpClient)` in a service, `inject(this.element, HttpClient)` in a directive, `@Inject(HttpClient)` in a component). `fetch` gives the response whatever its status (rejected only without a response: network, abort, a request that cannot be sent; never thrown at the call, nor by `next` in an interceptor); `json` (empty body: `undefined`) and `text` reject with an `HttpError` out of 200-299. Every request goes through the interceptors of `provideHttp`. For writes (POST, PUT, DELETE) call the client from a method; `httpRequest()` is for reading.

### HttpError (class)

```ts
class HttpError extends Error { readonly status: number; readonly statusText: string; readonly url: string; readonly headers: Headers; readonly body: unknown }
```

```ts
const error = this.user.error();
if (error instanceof HttpError && error.status === 404) { … }
const title = error instanceof HttpError ? (error.body as { title?: string } | undefined)?.title : undefined;
```

What a status out of 200-299 throws (`httpRequest()`, `json`, `text`), message `HTTP 404 Not Found for /api/users/7`: the path alone, fit for a page the server sends to everyone. `url` is the whole address (on the server the internal one of `withServerOrigin()`): for a log, never in a template. Its `body` is the API's error payload, read already (nothing to await): the value of a JSON body whatever its `Content-Type`, the text of any other, `undefined` for an empty one or one cut by the network. It is `unknown`: read its fields with `?.`, as a proxy may answer HTML or nothing in place of the API. `new HttpError(response, body)` takes both. Angular's `HttpErrorResponse` (`error` there is `body` here).

### pathSegment (function)

```ts
pathSegment(value: string | number): string
```

`encodeURIComponent()` refusing with a `TypeError` what no encoding keeps in its segment: `''`, `.` and `..` (`` `api/orders/${encodeURIComponent('..')}/items` `` asks `api/items`). In an `httpRequest()` the error is in `error()` and nothing is sent; return `undefined` instead while the value is not there yet.

### provideHttp (function)

```ts
provideHttp(...features: readonly HttpFeature[]): readonly [ValueProvider<…>]
```

```ts
// bootstrap.ts, the entry of the browser
await provideRoot([...provideHttp(withInterceptors([auth, retry])), ...provideRouter(routes, withGuards())]);

// entry-server.ts: the same interceptors, and what only the server uses
await provideRoot([
  ...provideHttp(withInterceptors([auth, retry]), withServerOrigin(process.env['API_ORIGIN'] ?? 'http://localhost:3000'), withForwardedCookies(['https://api.example.com'])),
  ...provideRouter(routes, withGuards())
]);
```

`withServerOrigin()` and `withForwardedCookies()` go in `entry-server.ts` alone: the browser ignores them (a warning in development), and its JavaScript may show the internal address to everyone.

The providers of the `HttpClient`, spread into `provideRoot`. Features merged: interceptors of each in their order, cookie origins added up, the origin of the last one giving one. Without it the client still works (no interceptor, the origin of `ssr.origin`). Angular's `provideHttpClient(...)`.

### withInterceptors (function)

```ts
withInterceptors(interceptors: readonly HttpInterceptor[]): HttpFeature
type HttpInterceptor = (request: Request, next: HttpNext, context: HttpContext) => Promise<Response>;
type HttpNext = (request: Request) => Promise<Response>;
type HttpContext = { inject: HttpInject; credentialed: boolean; pageRequest: Request | undefined };
```

```ts
const auth: HttpInterceptor = (request, next, { inject }) => {
  const token = inject(Session).token();
  if (!token || !request.url.startsWith('https://api.example.com/')) {
    return next(request);
  }
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return next(new Request(request, { headers }));
};
```

Angular's `HttpInterceptorFn`. Every request of the client goes through them, the first one called first, then `fetch`: an interceptor changes the request (a new `Request` from the one given, the URL already absolute), the response, or answers itself without calling `next` (a cache, below). A signal given to the new `Request` (`AbortSignal.timeout(5000)`, a limit on every request, whose error Safari calls `AbortError`; `timeout` of `HttpRequest` for one) aborts it beside the caller's, which stays. It sees every request, other origins included: one adding credentials checks where the request goes. `context.inject` (`HttpInject`, overloads as `inject` with `optional`/`merge`) reads the root of the document, never an element's providers. `context.credentialed` tells whether the request goes with credentials, as this interceptor receives it: a `Cookie` or `Authorization` header, or the visitor's cookies, never among its headers (in the browser those of its origin, whether there are any or not; on the server the page's, added after the interceptors). `context.pageRequest` is on the server the `Request` the page answers, `undefined` in the browser and in a prerendered page: the client forwards the cookies and the language by itself, an interceptor what else the API needs, by name and to the API alone, never all the headers (they hold the visitor's `Cookie`), nor in a page a cache may give to others (there the client takes off the visitor's `Cookie` and `Authorization` passed on as they are, no other header). The visitor's address, for an API limiting each: `pageRequest?.headers.get('X-Forwarded-For')?.split(',').at(-1)?.trim()`, there only when a proxy writes it, the last one alone being the proxy's (a visitor may send the header too).

A cache keeps its answers in a class of the root, one per document, so one per page on the server; never in a module variable, which every visitor of the server shares, unless it leaves out the `credentialed` requests and the answers in the visitor's language. It goes after the interceptors adding a token:

```ts
@ProvideIn('root')
export class HttpCache {
  public readonly answers = new Map<string, Response>();
}

export const cache: HttpInterceptor = async (request, next, { inject }) => {
  if (request.method !== 'GET') {
    return next(request);
  }
  const { answers } = inject(HttpCache);
  const key = `${request.headers.get('Accept')} ${request.url}`;
  const kept = answers.get(key);
  // The request of a reload() is `no-cache`: it wants the answer of now
  if (kept && !['no-cache', 'reload', 'no-store'].includes(request.cache)) {
    return kept.clone();
  }
  const response = await next(request);
  if (response.ok) {
    answers.set(key, response.clone());
  }
  return response;
};
```

### withServerOrigin (function)

```ts
withServerOrigin(origin: string): HttpFeature
```

The origin the server resolves relative URLs against and forwards the page's cookies to, in place of `ssr.origin` (and of the address the development server listens on): the address the server reaches its API by (`http://localhost:3000`, an internal host). Only the origin counts (a path is ignored: the `<base href>` applies). An absolute URL to `ssr.origin`, the site the browser loads, still gets the cookie. The browser keeps the `<base href>`. Throws a `TypeError` for a relative URL or another scheme than `http:`/`https:`.

### withForwardedCookies (function)

```ts
withForwardedCookies(origins: readonly string[]): HttpFeature
```

Other origins the server forwards the `Cookie` header of the page's request to, besides the one it resolves relative URLs against: an API of the same site on another host whose cookies the browser sends. Only to a request with `credentials: 'include'` (`httpRequest(() => ({ url: 'https://api.example.com/me', credentials: 'include' }))`), as the browser: without it the server would render for the user what the browser then loads as a guest. Never a third party: it would receive the user's session. Throws a `TypeError` like `withServerOrigin`.

### withSharedRequests (function)

```ts
withSharedRequests(): HttpFeature
```

`provideHttp(withInterceptors([auth]), withSharedRequests())`, in both entries: the equal `GET`s of a document (same URL, `credentials`, `cache` and headers reaching `fetch`, after the interceptors) asked for while the first is on its way are sent once, each caller receiving an object of its own; the rows of a list each loading the same data with `httpRequest()`. In the browser the answer is forgotten as it comes; on the server it serves the whole page, unless it failed or sets a cookie. A caller leaves without stopping the others, the last one aborts; each keeps its `timeout`. Shared: `httpRequest()`, `json()`, `text()`. Never: `HttpClient.fetch()`, `cache: 'no-store'` (to give to a `parse` reading `response.body` as it comes: a shared answer comes whole), another method (a `POST` query included). Any method but `GET`/`HEAD` of the `HttpClient` forgets the answers, as it starts and ends; `httpRequest()` only reads. Not a cache in time: that is the interceptor above.

### HttpFeature (type)

`{ interceptors?, origin?, cookieOrigins?, share? }`: what the `with*` functions give to `provideHttp`.

## Server

In a page `@xaendar/ssr` renders (the document holds the page; nothing of this reaches a browser bundle made by Vite or webpack, `xd build` included):
- A relative URL is resolved against `new URL(<base href>, origin)`, origin = `withServerOrigin()`, else on the development server of `@xaendar/build-tools` the address it listens on, else `ssr.origin` (in Vite's `middlewareMode` too, which knows no address). Never the origin of the request, which its `Host` header names (anyone writes it). Without an origin a relative URL throws (the resource is in `error`, not transferred, and the browser loads it). Absolute URLs pass as written. A URL is read as the browser reads it on the page: `https:host/path`, without slashes, is a path of a site on https, so a check such as `new URL(url, site).origin === site` on a URL from outside holds on the server too.
- The `Cookie` header of the page's request is forwarded only to the site (that origin, and the public one, `ssr.origin`, which `withServerOrigin()` replaces: unless `credentials: 'omit'`) and to the `withForwardedCookies()` ones (with `credentials: 'include'`), as the browser sends its cookies, decided on the request leaving the last interceptor (interceptors never see it; one sending the request elsewhere sends it without); never with `credentials: 'omit'`, never over a `Cookie` the request sets itself, never for a page a shared cache may keep (a `Cache-Control`, `CDN-Cache-Control`, `Surrogate-Control` or `Edge-Control` of a route, a guard or the entry without `private` nor `no-store`, or an `X-Accel-Expires` but `0`): written for a guest, its personal parts are loaded by the browser, and the development server warns of each request left without. The preloads of the routes are under the same rule, and the browser does not load their values again (load what is of the user with `httpRequest()` in a component). The guards and the initializers of the root ask before the route's headers are known and send them: when they did, or the API set a cookie or answered in the visitor's language (`Vary: Accept-Language`, avoided by giving the request an `Accept-Language` of its own), the page is sent with `Cache-Control: no-store` whatever its route says (a warning in development); `credentials: 'omit'` keeps the route's. The `Accept-Language` of the page's request goes to the same origins, whatever the `credentials`, unless the request gives one or a shared cache may keep the page: an API answers in the language of the visitor. No other header of the page.
- The `Set-Cookie`s those origins answer join the page's (`RenderedPage.headers['set-cookie']`, an array: a server of your own must send each one; `createRequestHandler` sends them with the `500` of a page that fails afterwards too), with the request's folder as `Path` when they name none, and the requests sent after them carry the new cookies: a rotated refresh token, a guest's basket, a CSRF session work as in the browser. Of a `withForwardedCookies()` origin, only the ones whose `Domain` covers the site. Not on a prerendered page nor one a shared cache may keep, nor for a request with its own `Authorization`/`Cookie`, nor the ones of a redirect `fetch` followed on the way.
- An `httpRequest()` that fails is written with `console.error` (`@xaendar/http: GET api/users/1 failed while the server rendered /users: …`), but for a status 4xx and a request aborted; the page is sent with what its template shows for the error.
- A request to the site carries `X-Xaendar-Page: 1` (to any origin when neither `ssr.origin` nor the development server tells the one of the site): the server of the pages answers it with a 404 when no API does, never with a page, whose requests would come back to it. An HTML page of the site cannot be fetched while rendering, only a file of the build.
- Requests are aborted with the page (its signal) and once it is over.
- Transfer: see `httpRequest()`'s `transfer`.
