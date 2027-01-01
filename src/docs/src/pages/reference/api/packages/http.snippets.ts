import type { SourceFile } from '../../../../core/sources/source-files.utils';

/**
 * The snippet `user-card.xd.component.ts`, shown by the API reference of http.
 */
export const USER_CARD: SourceFile = {
  name: 'user-card.xd.component.ts',
  lang: 'ts',
  code: `/**
 * The card of a user, fetched whenever the id changes.
 */
@WebComponent({
  selector: 'app-user-card',
  templateUrl: './user-card.xd.component.html'
})
export class UserCardComponent extends CustomElement {
  /**
   * The id of the user.
   */
  @Property.required()
  public accessor userId!: InputSignal<string>;
  /**
   * The user: the request is sent again when \`userId\` changes, the previous one aborted.
   */
  public readonly user = httpRequest<User>(() => \`/api/users/\${pathSegment(this.userId())}\`, { owner: this });

  /**
   * Describes what the request failed with.
   *
   * @param error - The error of the resource.
   * @returns A sentence for the reader.
   */
  public describe(error: unknown): string {
    return error instanceof HttpError && error.status === 404 ? 'No such user' : 'The user could not be loaded';
  }
}`
};

/**
 * The snippet `order.xd.component.ts`, shown by the API reference of http.
 */
export const PROBLEM: SourceFile = {
  name: 'order.xd.component.ts',
  lang: 'ts',
  code: `/**
 * Says what the request failed with, as the API says it.
 *
 * @param error - The error of the request.
 * @returns The message of the API, else one for the reader.
 */
public messageOf(error: unknown): string {
  const problem = error instanceof HttpError ? error.body as { readonly title?: string } | undefined : undefined;
  return problem?.title ?? 'The order could not be loaded';
}`
};

/**
 * The snippet `search.xd.component.ts`, shown by the API reference of http.
 */
export const SEARCH: SourceFile = {
  name: 'search.xd.component.ts',
  lang: 'ts',
  code: `/**
 * The words searched, empty until the reader types.
 */
public readonly query = signal('');
/**
 * The results: nothing is sent for an empty query; \`params\` is encoded into the URL.
 */
public readonly results = httpRequest<Product[]>(() => this.query() === '' ? undefined : {
  url: '/api/search',
  params: { q: this.query(), limit: 20 }
}, { owner: this, defaultValue: [] });`
};

/**
 * The snippet `cart.service.ts`, shown by the API reference of http.
 */
export const CART_SERVICE: SourceFile = {
  name: 'cart.service.ts',
  lang: 'ts',
  code: `/**
 * The cart of the reader, one per document.
 */
@ProvideIn('root')
export class CartService {
  /**
   * The client of the document.
   */
  private readonly _http = inject(HttpClient);

  /**
   * Adds a product to the cart.
   *
   * @param id - The id of the product.
   * @returns A promise of the line added, rejected with an HttpError for a failed status.
   */
  public add(id: string): Promise<CartLine> {
    return this._http.json<CartLine>({ url: '/api/cart', method: 'POST', body: { id } });
  }
}`
};

/**
 * The snippet `bootstrap.ts`, shown by the API reference of http.
 */
export const BOOTSTRAP: SourceFile = {
  name: 'bootstrap.ts',
  lang: 'ts',
  code: `await provideRoot([
  ...provideHttp(withInterceptors([auth, retry])),
  ...provideRouter(routes, withGuards())
]);
await import('./app/app.component');`
};

/**
 * The snippet `entry-server.ts`, shown by the API reference of http.
 */
export const ENTRY_SERVER: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `await provideRoot([
  ...provideHttp(
    withInterceptors([auth, retry]),
    // Never in bootstrap.ts, which every visitor downloads: the address the server reaches its API by, and another host of the site
    withServerOrigin(process.env['API_ORIGIN'] ?? 'http://localhost:3000'),
    withForwardedCookies(['https://api.example.com'])
  ),
  ...provideRouter(routes, withGuards())
]);`
};

/**
 * The snippet `bootstrap.ts` sharing the requests, shown by the API reference of http.
 */
export const SHARED: SourceFile = {
  name: 'bootstrap.ts',
  lang: 'ts',
  code: `await provideRoot([...provideHttp(withInterceptors([auth]), withSharedRequests())]);
await import('./app/app.component');`
};

/**
 * The snippet `forwarded.interceptor.ts`, shown by the API reference of http.
 */
export const FORWARDED: SourceFile = {
  name: 'forwarded.interceptor.ts',
  lang: 'ts',
  code: `export const forwarded: HttpInterceptor = (request, next, { pageRequest }) => {
  const address = pageRequest?.headers.get('X-Forwarded-For')?.split(',').at(-1)?.trim();
  if (!address || !request.url.startsWith('https://api.example.com/')) {
    return next(request);
  }

  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-For', address);
  return next(new Request(request, { headers }));
};`
};

/**
 * The snippet `retry.interceptor.ts`, shown by the API reference of http.
 */
export const RETRY: SourceFile = {
  name: 'retry.interceptor.ts',
  lang: 'ts',
  code: `/**
 * Sends a GET once more when the server is unavailable.
 */
export const retry: HttpInterceptor = async (request, next) => {
  const retried = request.method === 'GET' ? request.clone() : undefined;
  const response = await next(request);
  return response.status === 503 && retried ? next(retried) : response;
};`
};

/**
 * The snippet `cache.interceptor.ts`, shown by the API reference of http.
 */
export const CACHE: SourceFile = {
  name: 'cache.interceptor.ts',
  lang: 'ts',
  code: `/**
 * The answers a document keeps: on the server those of one page, so that no visitor receives the ones of another.
 */
@ProvideIn('root')
export class HttpCache {
  public readonly answers = new Map<string, Response>();
}

/**
 * Sends the GET of a URL once for each type asked (json() and text() differ), then answers it itself, but for a request which wants the answer of now, as the one of a reload().
 */
export const cache: HttpInterceptor = async (request, next, { inject }) => {
  if (request.method !== 'GET') {
    return next(request);
  }

  const { answers } = inject(HttpCache);
  const key = \`\${request.headers.get('Accept')} \${request.url}\`;
  const kept = answers.get(key);
  if (kept && !['no-cache', 'reload', 'no-store'].includes(request.cache)) {
    return kept.clone();
  }

  const response = await next(request);
  if (response.ok) {
    answers.set(key, response.clone());
  }

  return response;
};`
};

/**
 * The snippet `auth.interceptor.ts`, shown by the API reference of http.
 */
export const AUTH: SourceFile = {
  name: 'auth.interceptor.ts',
  lang: 'ts',
  code: `/**
 * Adds the token of the session to the requests of the API, never to another origin. A token the server does not
 * have (kept in the storage of the browser) leaves its requests without it there: give the resources it authenticates
 * \`transfer: false\`, or the browser adopts the value the server loaded as a guest.
 */
export const auth: HttpInterceptor = (request, next, { inject }) => {
  const token = inject(Session).token();
  if (!token || !request.url.startsWith('https://api.example.com/')) {
    return next(request);
  }

  const headers = new Headers(request.headers);
  headers.set('Authorization', \`Bearer \${token}\`);
  return next(new Request(request, { headers }));
};`
};
