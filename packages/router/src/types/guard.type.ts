import type { Token } from '@xaendar/di';
import type { NavigateOptions } from './navigate-options.type';
import type { PageResponse } from './page-response.type';
import type { RouteParams } from './route-path.type';
import type { Route } from './route.type';

/**
 * A value, or a promise of it.
 */
export type MaybeAsync<Value> = Value | PromiseLike<Value>;

/**
 * A redirect a guard asks for with options: the target as `router.navigate` takes it, the query, its handling and the
 * data of the navigation. It replaces the history entry when `replace` asks for it, or the navigation guarded did.
 */
export type RedirectCommand = {
  /**
   * The target: a path from the root of the application, or a query or a fragment of the path guarded.
   */
  readonly path: string;
  /**
   * The query added and its handling, the data of the navigation, whether it replaces the current history entry.
   */
  readonly options?: Pick<NavigateOptions, 'query' | 'queryHandling' | 'data' | 'replace'>;
  /**
   * The status of the response redirecting, on the server: 302 by default.
   */
  readonly status?: RedirectStatus;
  readonly url?: never;
} | ExternalRedirect;

/**
 * A redirect out of the application, which only a guard writing it asks for: the page of an identity provider, a login
 * on another origin, a path of the same origin the server answers. Never a string, which stays a path of the
 * application whatever it holds: a target taken from the URL (`returnTo`) is no open redirect. On the server the
 * response redirects there; in the browser the document navigates there, the navigation ending `redirected`.
 *
 * @example
 * ```ts
 * const signedIn: CanActivate = ({ inject, url }) => inject(Session).user() ? true : { url: `https://id.example.com/login?return=${encodeURIComponent(url)}` };
 * ```
 */
export type ExternalRedirect = {
  /**
   * The absolute URL, `http:` or `https:`.
   */
  readonly url: string;
  /**
   * The status of the response redirecting, on the server: 302 by default.
   */
  readonly status?: RedirectStatus;
  readonly path?: never;
  readonly options?: never;
};

/**
 * The status of a response redirecting: `301` and `308` for a page moved for good, which browsers and crawlers
 * remember, `302`, `303` and `307` for now.
 */
export type RedirectStatus = 301 | 302 | 303 | 307 | 308;

/**
 * What a guard answers: `true` lets the navigation go on, `false` refuses it, a target (as `router.navigate` takes it)
 * or a {@link RedirectCommand} navigates there instead.
 */
export type GuardResult = boolean | string | RedirectCommand;

/**
 * Injects into a guard the value of a token the root of the document gives (`provideRoot`): never the providers of an
 * element, a guard being called by the router, not by an element.
 */
export type GuardInject = {
  /**
   * Injects the values of an array token, every provider's.
   */
  <Value extends readonly unknown[]>(token: Token<Value>, options: { readonly merge: true; readonly optional?: boolean }): Value;
  /**
   * Injects the value of a token.
   */
  <Value>(token: Token<Value>, options?: { readonly optional?: false; readonly merge?: false }): Value;
  /**
   * Injects the value of a token, `undefined` when no provider gives it: `optional` is `true`, or a condition.
   */
  <Value>(token: Token<Value>, options?: { readonly optional?: boolean; readonly merge?: false }): Value | undefined;
};

/**
 * What a guard is called with: the navigation it guards, the route it is declared on and the means to reach the
 * services of the application.
 *
 * @template Path - The path of the route from the root (`:lang/users/:id`), which types `params`; any path by default.
 * @template FromPath - The path of the route shown when the navigation started, which types `from.params`.
 */
export type GuardContext<Path extends string = string, FromPath extends string = string> = {
  /**
   * The URL the navigation goes to, from the root of the application: path, query and fragment.
   */
  readonly url: string;
  /**
   * Its path, from the root of the application.
   */
  readonly path: string;
  /**
   * The parameters of the route the guard or the preload is declared on and of the routes above it, never the ones of
   * the routes below: under `accounts/:id`, the `:id` of `invoices/:id` is not the account's. In a `canDeactivate`,
   * whose route is left, every parameter of the destination.
   */
  readonly params: RouteParams<Path>;
  /**
   * Its query parameters, the first value of a repeated one.
   */
  readonly query: Readonly<Record<string, string>>;
  /**
   * The data of the navigation.
   */
  readonly data: unknown;
  /**
   * The URL shown when the navigation started, `/` and no parameter for the first one. In a `canDeactivate`, its
   * `params` are the ones of the route left and of the routes above it, never of the routes below.
   */
  readonly from: {
    readonly url: string;
    readonly path: string;
    readonly params: RouteParams<FromPath>;
  };
  /**
   * The type of the navigation, `initial` for the URL the page opens on, `reload` for the preloads `refresh()` runs again.
   */
  readonly navigationType: NavigationType | 'initial';
  /**
   * The route the guard is declared on.
   */
  readonly route: Route;
  /**
   * The routes the destination matches, the outermost first, as `router.matches()` will give them: one guard of a
   * layout reads there what its nested routes ask for (their `meta`). In a `canMatch`, whose routes below are not
   * matched yet, the routes down to the guarded one.
   *
   * @example
   * ```ts
   * // on the route of the layout: every page below it tells the role it needs in its meta
   * const allowed: CanActivate = ({ matches, inject }) =>
   *   matches.every(route => !route.meta?.role || inject(Session).has(route.meta.role)) || '/forbidden';
   * ```
   */
  readonly matches: readonly Route[];
  /**
   * Injects a value the root of the document gives, at any time, after an `await` too: `inject(token)` from
   * `@xaendar/di` works only while a provider creates a value.
   */
  readonly inject: GuardInject;
  /**
   * Aborted when another navigation starts before the guard answers: the router then ignores its answer.
   */
  readonly signal: AbortSignal;
  /**
   * The request of the page rendered on the server, as the entry gives it to `renderPage` (`request`): its headers and
   * cookies. `undefined` on the server when the entry gives none (`xd prerender`), and in the browser, which calls the
   * guards of the first URL again: there the API tells who is asking, as no script reads an `HttpOnly` cookie.
   *
   * @example
   * ```ts
   * const signedIn: CanActivate = async ({ request, inject, signal }) =>
   *   (request ? /(^|; )session=/.test(request.headers.get('cookie') ?? '') : (await inject(HttpClient).fetch('/api/session', signal)).ok) || '/login';
   * ```
   */
  readonly request: Request | undefined;
  /**
   * The response of the page rendered on the server, for what depends on the request: a cookie to set, a header, a
   * status. `undefined` in the browser, where a guard writes `document.cookie` or calls the API instead.
   *
   * @example
   * ```ts
   * const signedIn: CanActivate = async ({ request, response, inject }) => {
   *   // in the browser, which gives no request, the service asks the API
   *   const session = await inject(Sessions).renew(request?.headers.get('cookie'));
   *   response?.headers.append('set-cookie', `session=${session.id}; Path=/; HttpOnly; Secure; SameSite=Lax`);
   *   response?.headers.set('cache-control', 'private, no-store');
   *   return session.user !== null || '/login';
   * };
   * const product: Preload<Product, 'products/:id'> = async ({ params, response, inject }) => {
   *   const found = await inject(Catalog).find(params.id);
   *   if (found.discontinued && response) {
   *     response.status = 410; // the error page of notFound(), answered as gone
   *   }
   *
   *   if (found.discontinued) {
   *     throw notFound();
   *   }
   *
   *   return found;
   * };
   * ```
   */
  readonly response: PageResponse | undefined;
};

/**
 * Tells whether a route matches: `false` makes the router try the routes after it, as if its path did not match (two
 * pages on the same path, a feature flag, a route hidden behind the not-found one). Called for each navigation to a new
 * path reaching the route, the parameters of the same route changing included.
 *
 * N.B. Deliberate: a method, so that a guard typed for the path of its route is accepted in the routes (the parameters
 * of methods are bivariant).
 *
 * @template Path - The path of the route from the root, which types `params` (`CanMatch<'users/:id'>`).
 */
export type CanMatch<Path extends string = string> = {
  bivariance(context: GuardContext<Path>): MaybeAsync<GuardResult>;
}['bivariance'];

/**
 * Tells whether the navigation enters a route: called when the route was not shown, or was with other parameters, its
 * own or the ones of the routes above (or with `force`), the outermost route first.
 *
 * For the first URL of a page rendered on the server it is called there, then in the browser before the page hydrates: a
 * guard answering `true` on the server lets the browser decide, and what it writes in a service is there on both sides.
 *
 * N.B. Deliberate: a method, as {@link CanMatch}.
 *
 * @template Path - The path of the route from the root, which types `params` (`CanActivate<'users/:id'>`).
 */
export type CanActivate<Path extends string = string> = {
  bivariance(context: GuardContext<Path>): MaybeAsync<GuardResult>;
}['bivariance'];

/**
 * Tells whether the navigation leaves a route: called with the element of the route (`undefined` for a route showing
 * none, or before its outlet shows it), the innermost route first.
 *
 * N.B. Deliberate: a method, so that a guard typed for the class of its element is accepted in the routes whatever the
 * element (the parameters of methods are bivariant).
 *
 * @template Element - The class of the element of the route.
 * @template Path - The path of the route from the root, which types `from.params`, the route being the one left:
 *   `params` are the ones of the destination.
 */
export type CanDeactivate<Element extends globalThis.Element = HTMLElement, Path extends string = string> = {
  bivariance(element: Element | undefined, context: GuardContext<string, Path>): MaybeAsync<GuardResult>;
}['bivariance'];
