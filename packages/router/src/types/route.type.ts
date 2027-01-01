import type { Provider } from '@xaendar/di';
import type { CanActivate, CanDeactivate, CanMatch, RedirectStatus } from './guard.type';
import type { Preloads } from './preload.type';
import type { RouteMeta } from './route-meta.type';
import type { RouteTitle } from './title-context.type';

/**
 * A route of the table `provideRouter` takes: the segments of the path it matches, the element its outlet shows and the
 * routes nested in it, shown by an outlet in that element; or a redirect to another path.
 *
 * @example
 * ```ts
 * const routes = defineRoutes([
 *   { path: '', component: HomePage },
 *   { path: 'users/:id', load: () => import('./user.page').then(module => module.UserPage) },
 *   { path: 'admin', component: AdminLayout, canActivate: [({ inject }) => inject(Auth).isAdmin() || '/login'],
 *     children: [{ path: 'logs', component: LogsPage }] },
 *   { path: 'people/:id', redirectTo: '/users/:id' },
 *   { path: '**', component: NotFoundPage }
 * ]);
 * ```
 */
export type Route = ViewRoute | RedirectRoute;

/**
 * What every route has: its path and the guards telling whether it matches.
 */
type RouteBase = {
  /**
   * The segments matched, separated by `/`, relative to the parent route: `''` for none, `:name` for a parameter
   * (decoded in `router.params()`), `**` for every segment left (a not-found route, last of its list). A static segment is written as it reads (`über-uns`) or as the browser
   * writes it in the URL (`%C3%BCber-uns`), and matches every valid spelling of it in an URL (`/%c3%bcber-uns`).
   */
  readonly path: string;
  /**
   * Called in order when a navigation reaches the route: the first answer that is not `true` stops them, `false`
   * making the router try the routes after this one.
   */
  readonly canMatch?: readonly CanMatch[];
  /**
   * `false` leaves the route, and the routes nested in it, out of the pages `xd prerender` writes when it reads the
   * table (`"prerender": true` in `xaendar.json`): a page of the signed-in user, a redirect the host should not
   * answer. The router never reads it.
   */
  readonly prerender?: boolean;
};

/**
 * The names of the headers a server writes itself for a page it renders, in the cases they are usually written in:
 * the page is always HTML, and its `Location` is the one of a redirect.
 */
type ServerHeader = 'Content-Type' | 'content-type' | 'Content-type' | 'CONTENT-TYPE' | 'Location' | 'location' | 'LOCATION';

/**
 * The headers a route gives the response of its page: any but the ones the server writes itself, `Content-Type` and
 * `Location`, refused by the type in their usual cases and left out of the response in any other.
 */
export type RouteHeaders = Readonly<Record<string, string>> & { readonly [Name in ServerHeader]?: never };

/**
 * A route showing an element, or holding routes nested in it.
 */
export type ViewRoute = RouteBase & {
  /**
   * The class of the element the outlet creates for the route, a custom element already defined.
   */
  readonly component?: CustomElementConstructor;
  /**
   * Loads the class of the element, once, the first time a navigation matches the route: the navigation ends once it
   * is loaded, so the outlet shows the previous page meanwhile. Loaded after the guards, never for a route refused.
   */
  readonly load?: () => Promise<CustomElementConstructor>;
  /**
   * The routes nested in this one, matched by the segments following its own and shown by an outlet in its element.
   */
  readonly children?: readonly Route[];
  /**
   * The values the route provides, with `withRouteProviders()`, to its element, to the routes nested in it and to what
   * they render, and to its guards and preloads: created the first time they are injected, they live while a route
   * matched is this one or one nested in it, whatever the parameters, the query or a navigation with `force`, and are
   * disposed of once the navigation leaving it is shown. A route without element shares them between the routes
   * nested in it. A `value` is shared by every navigation and every request on the server: give mutable state with a
   * class or a `factory`.
   *
   * @example
   * ```ts
   * { path: 'admin', providers: [AdminStore], children: [{ path: 'users', component: UsersPage }, { path: 'settings', component: SettingsPage }] }
   * ```
   */
  readonly providers?: readonly Provider[];
  /**
   * Called in order before a navigation enters the route: the first answer that is not `true` refuses or redirects
   * the navigation.
   */
  readonly canActivate?: readonly CanActivate[];
  /**
   * Called in order before a navigation leaves the route, with its element: the first answer that is not `true`
   * refuses or redirects the navigation.
   */
  readonly canDeactivate?: readonly CanDeactivate[];
  /**
   * The values loaded before the route is shown, with `withPreloads()`, by key, read with `router.preloaded()`: the
   * navigation waits for them, after its guards, the previous page shown meanwhile. Called again when the parameters of
   * the path change, with `force` and by `refresh()`, never for a change of the fragment alone, nor of the query unless
   * `preloadOn` names it. All the preloads of a navigation run at once: one needing the values of the routes above asks
   * for them with its second argument (see `Preload`).
   */
  readonly preload?: Preloads;
  /**
   * What of the query the preloads of the route depend on: the keys whose values, all of them in their order, make them
   * run again when they change (`['page', 'sort']`), or `true` for any change of the query. Only the preloads of this
   * route run again: its element is kept, no guard is called, and the other routes keep their values.
   *
   * @example
   * ```ts
   * { path: 'products', component: ProductsPage, preload: { products }, preloadOn: ['page', 'sort'] }
   * ```
   */
  readonly preloadOn?: readonly string[] | true;
  /**
   * How long the values the route preloaded are reused by a move back or forward in the history to the entry that
   * showed them, with `withPreloadCache()`: the milliseconds since they were loaded, or `true` while the entry is in the
   * history. Without it, or past it, a move in the history preloads them again.
   *
   * @example
   * ```ts
   * { path: 'users/:id', component: UserPage, preload: { user }, preloadKeep: 5 * 60_000 }
   * ```
   */
  readonly preloadKeep?: number | true;
  /**
   * Whether the page is kept when a navigation leaves the route, with `withKeepAlive()`: its element leaves the document
   * with its state, and the next navigation to the route with the same parameters shows it again instead of creating
   * one. Its components run `onDisconnect` and `onConnect`, never `onDestroy`.
   *
   * @example
   * ```ts
   * { path: 'products', component: ProductsPage, keepAlive: true }
   * ```
   */
  readonly keepAlive?: true;
  /**
   * The element shown in place of the route, and of the routes nested in it, when one of their guards, preloads or
   * loadings throws: the navigation then goes on to its URL, and the element reads the error with `router.error()`.
   * The innermost route declaring one, from the one failing, wins; else the one of `withErrorComponent()`. The router
   * writes the error to the console, on the server too, unless it is the one of `notFound()`.
   */
  readonly errorComponent?: CustomElementConstructor;
  /**
   * The title of the page while the `errorComponent` of this route is shown, else the one given to
   * `withErrorComponent()`. A function reads what was thrown too (`({ error }) => isNotFound(error) ? …`). Never read on
   * a route without `errorComponent`: the error page is then of a route above, with the title of that route.
   */
  readonly errorTitle?: string | RouteTitle;
  /**
   * The title of the page, written to `document.title` once shown (through the `title` option of `provideRouter`): the
   * one of the innermost route matched declaring one wins. A function reads the parameters, the query and the values
   * preloaded (`({ preloaded }) => preloaded.user.name`).
   */
  readonly title?: string | RouteTitle;
  /**
   * The status of the response of the page rendered on the server (`404` for a `**` route showing a page not found): the
   * one of the innermost route matched declaring one wins, 200 by default. The browser never reads it.
   */
  readonly status?: number;
  /**
   * Headers of the response of the page rendered on the server (`Cache-Control`, `X-Robots-Tag`): the ones of every
   * route matched, the innermost winning for a name (whatever its case: the names are given in lowercase), unless the
   * entry set that name itself; `Vary` and `Set-Cookie`, which hold a list, add up instead: the ones of the entry, of
   * every route matched and of the guards. The browser never reads them; `xd prerender` records them, without
   * `Set-Cookie`, for the server. Never `Content-Type` nor `Location`, which the server writes itself (see
   * {@link RouteHeaders}).
   *
   * The ones for the caches (`Cache-Control`, `CDN-Cache-Control`, `X-Accel-Expires`) never reach a page whose guards
   * were called to answer a request when they are given above the route of its guard: a cache would give what one
   * visitor sees to another.
   */
  readonly headers?: RouteHeaders;
  /**
   * The data the route carries for the application, which the router never reads: typed by completing `RouteMeta`.
   */
  readonly meta?: RouteMeta;
  /**
   * Only on a redirect route.
   */
  readonly redirectTo?: never;
};

/**
 * A route redirecting the paths it matches, whole, to another one.
 */
export type RedirectRoute = RouteBase & {
  /**
   * The path navigated to instead, from the root of the application (one starting with `./` or `../` is resolved from
   * the path redirected, as the `href` of a link): its `:name` segments take the parameters matched (`'/users/:id'`),
   * and it keeps the query and the fragment of the navigation unless it has its own.
   */
  readonly redirectTo: string;
  readonly component?: never;
  readonly load?: never;
  readonly children?: never;
  readonly canActivate?: never;
  readonly canDeactivate?: never;
  readonly providers?: never;
  readonly preload?: never;
  readonly preloadOn?: never;
  readonly preloadKeep?: never;
  readonly keepAlive?: never;
  readonly errorComponent?: never;
  readonly errorTitle?: never;
  readonly title?: never;
  /**
   * The status of the response redirecting, on the server: `302` by default, `301` or `308` for a page moved for good.
   * A redirect followed by another one of a different status answers `302`.
   */
  readonly status?: RedirectStatus;
  readonly headers?: never;
  readonly meta?: never;
};
