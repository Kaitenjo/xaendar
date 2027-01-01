# Router

## `@xaendar/router`

Router for any web component, on `@xaendar/di` and independent of `@xaendar/core`, on the Navigation API only (Baseline 2026: no History API fallback, no hash URLs, real paths). Routes are data, guarded by plain functions (`canMatch`, `canActivate`, `canDeactivate`, `redirectTo`); the router of each document is a root value of `@xaendar/di`; the URL is exposed as signals read by calling them (`router.params()`), built on the global TC39 `Signal` the application installs with `loadSignals()` first. A change of the query, the fragment, the parameters or the data keeps the routed elements; another route, or `navigate(url, { force: true })`, creates them again. Links are plain `<a href>`: the Navigation API intercepts their clicks, no directive. On the server (`@xaendar/ssr`), the root of each page `renderPage(App, undefined, { url })` renders starts the router on that URL: guards and preloads run with the page's signal, each outlet writes the element of its route, and the page gets its `status` (302 + `location` for a redirect, 403 for a guard refusing, 404 for no route or `notFound()`, 500 for another error page, else the innermost route's `status`, 200), and its `title`; `start()` does nothing on the server without a page.

### Route, defineRoutes

```ts
type Route = ViewRoute | RedirectRoute;
type ViewRoute = {
  readonly path: string;                                   // 'users/:id', '' (none), '**' (every segment left); a static segment as it reads ('über-uns') or encoded, matching any valid spelling in the URL
  readonly component?: CustomElementConstructor;
  readonly load?: () => Promise<CustomElementConstructor>;
  readonly children?: readonly Route[];
  readonly providers?: readonly Provider[];               // with withRouteProviders(): services of @xaendar/di for its element, its nested routes, its guards and preloads, disposed of once the route is left
  readonly canMatch?: readonly CanMatch[];
  readonly canActivate?: readonly CanActivate[];
  readonly canDeactivate?: readonly CanDeactivate[];
  readonly preload?: Preloads;                             // with withPreloads(): { key: Preload }, read in router.preloaded()
  readonly preloadOn?: readonly string[] | true;           // the query keys its preloads depend on, true for any
  readonly preloadKeep?: number | true;                    // with withPreloadCache(): its values reused by back/forward to their entry, for ms since loaded or (true) while the entry is in the history
  readonly keepAlive?: true;                               // with withKeepAlive(): the page left is set aside with its state and shown again (see Preloads)
  readonly errorComponent?: CustomElementConstructor;      // shown in place of the route when it fails
  readonly errorTitle?: string | RouteTitle;               // the title while that errorComponent is shown, else the one of withErrorComponent(); never read without errorComponent
  readonly title?: string | RouteTitle;                    // RouteTitle<Path>: (context: TitleContext<Path>) => string; TitleContext: { params, query, preloaded, error? }
  readonly status?: number;                                 // the HTTP status on the server (404 on a ** route), 200 by default
  readonly headers?: RouteHeaders;                         // response headers on the server ('Cache-Control'), the innermost route winning; never Content-Type nor Location (a type error)
  readonly meta?: RouteMeta;                               // never read by the router; complete RouteMeta
  readonly prerender?: boolean;                            // false: xd prerender ("prerender": true) leaves the route and its nested routes out; on a redirect route too
};
type RedirectRoute = {
  readonly path: string;
  readonly redirectTo: string;                             // '/users/:id', absolute from the root of the application
  readonly canMatch?: readonly CanMatch[];                 // component, load, children, providers, canActivate, canDeactivate, preload, preloadOn, preloadKeep, errorComponent, errorTitle, title, meta: never
};
defineRoutes<const Routes extends readonly Route[]>(routes: Routes): Routes
```

The first route in the order of the table whose segments match the beginning of the path, whose `canMatch` guards let it and whose nested routes match the rest wins (put `**` last; what it matched is `router.params()['**']`, decoded and joined by `/`). No optional nor pattern syntax: `:id?` and `:id(\d+)` are names. Optional: `{ path: 'users', load, children: [{ path: ':id' }] }` keeps one element for `/users` and `/users/42`, without a nested outlet; a `title` or `preload` reading `id` goes on the nested route. Checked: `const numericId: CanMatch<':id'> = ({ params }) => /^\d+$/.test(params.id)` in `canMatch: [numericId]` (`withGuards()`), declared apart so that `params.id` is a `string`; a value refused goes on to the next routes. `:name` segments are decoded into `router.params()`, the innermost route winning for a name repeated. A route with `children` matches alone when no segment is left (its nested outlet empty). A route without `component` nor `load` shows nothing: its nested routes are shown by the outlet of its depth. `load` runs once, the first time a navigation matches the route, after its guards (a route refused never downloads its code): the navigation ends once loaded, the previous page staying meanwhile; a failure shows the error page (see Error pages), else rejects the `navigate`, and is tried again next time.

A redirect route matches the whole path only (never a beginning followed by more segments) and takes `canMatch` only. `redirectTo` is a path from the root of the application (a leading `/` or not; one starting with `./` or `../` is resolved from the path redirected, as an `href`), its `:name` segments filled with the parameters matched (encoded again) and a `**` segment with the rest a `**` of its path matched (`{ path: 'blog/**', redirectTo: '/news/**' }`); it keeps the query, the fragment and the `data` of the navigation, unless it has its own query or fragment (`'users/:id?tab=x#top'`).

```ts
export const routes = defineRoutes([
  { path: '', component: HomePage },
  { path: 'users/:id', load: () => import('./user.page.xd.component').then(module => module.UserPage) },
  { path: 'people/:id', redirectTo: '/users/:id' },
  { path: 'admin', component: AdminLayout, canActivate: [isAdmin], children: [{ path: 'logs', component: LogsPage }] },
  { path: '**', component: NotFoundPage }
]);
```

### Typed routes: Register, RouteTarget, RouteParams

```ts
// app.routes.ts (written so by xd new --routing)
export const routes = defineRoutes([...]);
declare module '@xaendar/router' {
  interface Register { readonly routes: typeof routes }
}
type RegisteredRoutes          // typeof routes once registered, else readonly Route[]
type RouteTarget<Target extends string, Routes = RegisteredRoutes>   // Target when it matches a route, else `No route matches "${Target}"`
type ActiveTarget<Target extends string, Routes = RegisteredRoutes>  // the same, the beginning of a route being enough (isActive)
type ProposedTarget<Routes = RegisteredRoutes>  // (string & {}) | '/' | '/users/new' | …: the constraint of a target, which the editor completes in `.ts` files
type RoutePattern<Routes = RegisteredRoutes>  // '' | 'users/:id' | 'users/:id/edit' | ':lang/guide/**' | … (catch-alls '**', ':lang/**' left out)
type RouteParams<Path extends string>         // RouteParams<':lang/users/:id'> = { readonly lang: string; readonly id: string } (+ '**'); any record for string
```

Types only, nothing at runtime. With the table registered, `navigate`, `href`, `prefetch`, `back`, the `navigate` of `startRouter`'s harness and the `to` of `@@routerLink`/`@@prefetch` (generic `<const Target extends ProposedTarget>`, `RouteTarget<Target>`; the directives `<const To>`) refuse at compile time a target matching no route; `isActive` takes an `ActiveTarget`. The target is inferred as its literal and compared segment by segment, slashes, query and fragment set aside: `:name` takes any segment, `**` the rest, a route with `children` matches its own path, a leaf or a redirect its whole path only; a template literal segment (`` `/users/${id}` ``) fills a parameter. In a template the compiler types a static attribute value as its literal: `<a @@routerLink(to="/user/42")>` is an error there.

- With no configuration, a project that registers its table gets from the compiler extension of the package (`@xaendar/router/compiler`, below), for the `to` of `@@routerLink`/`@@prefetch`: one readable error with the closest path (`No route matches "/usres/42". Did you mean "/users/:id"?`), the completion of the paths, hover and go to definition of the route. `xd start` and `xd build` warn about the mistakes of a `defineRoutes` table (`checkRoutes` below). `router.navigate('/usres')` in code keeps the error of TypeScript; there the editor proposes the paths without parameters (`navigate`, `href`, `isActive`, `prefetch`, `back`), never the ones to fill in.
- Never checked: a `string` (computed at runtime; the router still keeps it in the application), `?…`, `#…`, a dot segment (`./x`, `../x`, `.`, `..`), `''`, and every target of an unregistered table, one typed `readonly Route[]` / with a path computed at its root, or one made of catch-alls only (`**`, `:lang/**`). A path computed deeper (children typed `readonly Route[]`, `path: someString`) takes any rest of the path below its parents, its children unread, the other routes still checked (`RoutePattern` writes it `admin/${string}`).
- Limits: `${string}` stands for one segment, though at runtime it may hold `/` or be empty: write a value that is free text with the native `encodeURIComponent` (`` `/files/${encodeURIComponent(name)}` ``, in `navigate`, `href` and `to`), else `a/b` is two segments and `C#` arrives as `C`; `router.params()` gives the original back, never decode it. It does not cover `''`, `.` and `..`: check for them first; static segments are compared as written (`über-uns` never matches a route written `%C3%BCber-uns`, though the router matches both: write targets and routes alike); the targets of redirects (`redirectTo`, a guard's string or `RedirectCommand`) stay `string`: check them with `checkLinks` of `@xaendar/router/testing` in a spec.
- An inline guard in the table whose return expression calls the router (`({ inject }) => inject(Router).isActive('/x') || '/login'`) makes the table circular, with an expression or a block body: TypeScript reports it (TS2502, plus TS7022/TS7024 under `noImplicitAny`, i.e. `strict`) and types the table `any`, so nothing is checked. Annotate the return (`({ inject }): GuardResult => …`) or declare the guard with its type (`const guard: CanActivate<typeof ADMIN> = …`); declared apart without a type it stays circular.
- Guards, preloads and titles take the path of their route from the root as their last type parameter (`CanActivate<'users/:id'>`, `CanMatch<Path>`, `CanDeactivate<EditorPage, Path>` for `from.params`, `Preload<User, Path>`, `RouteTitle<Path>`, `GuardContext<Path, FromPath>`, `TitleContext<Path>`): `params` is `RouteParams<Path>`. They are bivariant method types, so a callback typed for one path is accepted in any route: nothing ties the explicit `Path` to the route. Keep the path in a constant used by both (`const USER = 'users/:id'` → `{ path: USER, preload: { user } }` and `Preload<User, typeof USER>`); nested under `:lang`, the path from the root is `:lang/users/:id`.

```ts
const USER = 'users/:id';
const user: Preload<User, typeof USER> = ({ params, inject, signal }) => inject(Api).getUser(params.id, { signal });
const title: RouteTitle<typeof USER> = ({ params }) => `User ${params.id}`;
// { path: USER, component: UserPage, preload: { user }, title }
router.navigate(`/users/${id}`);   // ok
router.navigate('/user/42');       // error: No route matches "/user/42"
```

### Guards: CanMatch, CanActivate, CanDeactivate

```ts
type CanMatch<Path extends string = string> = (context: GuardContext<Path>) => MaybeAsync<GuardResult>  // bivariant method types, all three
type CanActivate<Path extends string = string> = (context: GuardContext<Path>) => MaybeAsync<GuardResult>
type CanDeactivate<E extends Element = HTMLElement, Path extends string = string> = (element: E | undefined, context: GuardContext<string, Path>) => MaybeAsync<GuardResult>  // Path: the route left, types from.params
type MaybeAsync<Value> = Value | PromiseLike<Value>
type GuardResult = boolean | string | RedirectCommand
type RedirectCommand = {
  readonly path: string;
  readonly options?: Pick<NavigateOptions, 'query' | 'queryHandling' | 'data' | 'replace'>;
  readonly status?: RedirectStatus;                        // of the response on the server, 302 by default
} | ExternalRedirect
type ExternalRedirect = { readonly url: string; readonly status?: RedirectStatus }  // out of the application: absolute http(s) URL
type RedirectStatus = 301 | 302 | 303 | 307 | 308
type GuardContext<Path extends string = string, FromPath extends string = string> = {
  readonly url: string;                                    // '/admin/logs?x=1#top', from the root of the application
  readonly path: string;                                   // '/admin/logs'
  readonly params: RouteParams<Path>;                      // in a canMatch: the routes matched so far only
  readonly query: Readonly<Record<string, string>>;        // first value of each parameter
  readonly data: unknown;                                  // the data of the navigation
  readonly from: { readonly url: string; readonly path: string; readonly params: RouteParams<FromPath> };
  readonly navigationType: NavigationType | 'initial';     // 'initial' for the URL the page opens on
  readonly route: Route;                                   // the route the guard is declared on
  readonly inject: GuardInject;                            // inject(Token, { optional?, merge? }): the root's providers (with withRouteProviders(), the route's and the routes' above first)
  readonly signal: AbortSignal;                            // aborted when a newer navigation supersedes this one
  readonly matches: readonly Route[];                      // the routes the destination matches, outermost first (a canMatch: down to its route): a layout's guard reads the meta of the pages below
  readonly request: Request | undefined;                   // on the server, the request rendered (renderPage's options.request); undefined in the browser
  readonly response: PageResponse | undefined;             // on the server, the response of the page: { status: number | undefined, readonly headers: Headers }; undefined in the browser
}
```

Guards are plain functions in arrays on the routes: no classes, no DI decorators. Each answers `true` (go on), `false` (refuse), a target string (as `router.navigate` takes it: a path from the root, or `?…`/`#…` relative to the URL guarded) or a `RedirectCommand` `{ path, options: { query, queryHandling, data, replace } }`, synchronously or as a promise. They run one after the other and the first answer that is not `true` wins.

- `canMatch`: `false` makes the router try the routes after this one, as if its path did not match: two pages on the same path (`/dashboard` for admins and for users), a feature flag, a route hidden behind the not-found one. Called on every navigation to a new path reaching the route, a change of the parameters of the same route included; `context.params` holds the parameters matched so far.
- `context.params` of a guard, of a preload and of a `title` function: the parameters of its own route and of the routes above, never of the ones below. With `invoices/:id` under `accounts/:id`, the guard of the account reads the id of the account, while `router.params()` gives the id of the invoice alone: name them apart (`checkRoutes` tells it, `repeated`). A `canDeactivate` reads its own route in `from.params`, `params` being the destination's.
- `canActivate`: called for the routes the navigation enters, and for the ones already shown with other parameters, their own or the ones of the routes above (`/users/1` → `/users/2`: the element stays, the guards answer again), the outermost first.
- `canDeactivate(element, context)`: called for the routes the navigation leaves, the innermost first, with the element the outlet shows for the route (`undefined` for a route showing none, or not shown yet). Type it for its page (`CanDeactivate<EditorPage>`): it is accepted in the table.
- Order: `canMatch` during the match, then `canDeactivate` of the routes left, then `canActivate` of the routes entered or shown with other parameters. A change of the query or the fragment alone calls no guard; `force: true` calls every guard again (the routes left and entered being all of them).
- A redirect is guarded again as a navigation of its own, up to 10 redirects: then `navigate` rejects with an `Error` naming the chain. A guard's target string drops the `data` of the navigation; `RedirectCommand.options.data` sets it. The redirect replaces the history entry when `options.replace` asks for it, or the navigation guarded did.
- `context.inject(Token, { optional?, merge? })` injects the values of the root (`provideRoot`), at any time, after an `await` too; with `withRouteProviders()`, first the `providers` of the route and of the routes above (a `canMatch` guard: the routes above only; see Route providers). Never call `inject(token)` of `@xaendar/di` in a guard (it throws: it works only while a provider creates a value), and never expect the providers of an element (`@Provide`): the router, not an element, calls the guard.
- On the server `context.request` is the Fetch `Request` being rendered (cookies, headers), when the entry gives it to `renderPage` (`{ url, request, signal }`, as the generated `entry-server.ts` does); `undefined` in the browser, where the guards of the first URL run again: ask the API there (an `HttpOnly` cookie is never readable), or a guard reading the request alone refuses the page the server let in. A cookie scripts may read: `readCookie('tour', request)` of `@xaendar/common` (header of the request on the server, `document.cookie` in the browser, value decoded), never a `RegExp` on the header. A service a class or a factory creates may keep what a guard reads of the request, one per page; a `value` given to `provideRoot` is shared by every request.
- A redirect out of the application is the command `{ url }` (`ExternalRedirect`: an absolute `http:`/`https:` URL, an identity provider, a path the server answers written with its origin), never a string nor a `path`, which stay paths of the application whatever they hold (a `returnTo` taken from the query is no open redirect). The server answers the redirection; the browser navigates the document there and `navigate` resolves `'redirected'`; another URL fails the navigation with a `TypeError`. `status` (of a command, of a `redirectTo` route: `{ path: 'old', redirectTo: '/new', status: 301 }`) is the status of the server's response, 302 by default; several redirects in a row keep one only when they all ask for the same.
- On the server `context.response` is the response of the page, one `PageResponse` shared by every guard and preload of the navigation: `response?.headers.append('Set-Cookie', …)`, `.set('Vary', 'Cookie')`, `response.status = 410` before `throw notFound()`. Its headers are sent with whatever is answered (page, error page, redirect, navigation refused; not when an error has no error page to show it: the rendering rejects and the server answers its own 500), over the routes' `headers` and under the ones the entry wrote on the page; each `Set-Cookie` is its own header (`RenderedPage.headers` is `Record<string, string | string[]>`: with a Fetch `Response`, `append` each value of an array), and a page sent with one given here never stays in a cache: a `public` of its route, or of the entry, becomes `no-store`. Its `status` wins over the router's (route `status`, 404/500, 403), never over the entry's nor over a redirect's, which its `RedirectCommand` or its `redirectTo` route gives (`status`). Always test it: `undefined` in the browser.
- `headers` of a route are sent with its page by the server (`{ 'Cache-Control': 'private, no-store' }`): every route shown, the innermost winning for a name whatever its case (given in lowercase), but `Vary` and `Set-Cookie`, which add up across the entry, the routes and the guards' `response.headers` (the fields of `Vary` united, every cookie sent: `response.headers.append('Vary', 'Cookie')` never drops the route's `Accept-Language`); none for an error page, a redirect or a navigation refused. `Content-Type` and `Location` are the server's: a type error in a route (`RouteHeaders`), dropped from a guard's `response.headers`; what answers a file or JSON is a server handler listed in `withServerPaths()`. A page whose guards were called for a request gets `Cache-Control: no-store` unless the route of the guard, a route below it, a guard or the entry gives another (the `Cache-Control: public` of a section never reaches a page guarded inside it: repeat it on that page if everyone let in sees the same); always, over one that lets a shared cache keep it, when a guard asked the API with the visitor's cookies through `HttpClient`.
- `context.signal` aborts when another navigation starts before the guard answers: the router ignores its answer; pass it to the request to cancel it: `inject(HttpClient).fetch('/api/session', signal)` (`@xaendar/http`), never `fetch('/api/session')`, whose relative URL fails on the server (`Failed to parse URL`) and which sends no cookie of the visitor there.
- A guard waiting for a signal of the application: `await until(user, { abortSignal: signal })` of `@xaendar/reactivity`, `user` a `resource` (the wait ends for a guest too), in the browser; on the server read `request`, a resource with `owner: null` loading nothing there.
- What a guard throws (or its promise rejects with) rejects the `navigate`; for a link, it is reported with `reportError`.

### Preload, Preloads

```ts
type Preload<Value = unknown, Path extends string = string> = (context: GuardContext<Path>, parent: () => Promise<Readonly<Record<string, unknown>>>) => MaybeAsync<Value>  // bivariant
type Preloads = Readonly<Record<string, Preload>>
```

The `resolve` of other routers, blocking, with `provideRouter(routes, withPreloads())`: the navigation waits for the values of its routes, the previous page and the URL staying meanwhile, and the page reads them in `router.preloaded()` at its first render.

```ts
const user: Preload<User | null, 'users/:id'> = ({ params, inject, signal }) => inject(UserApi).get(params.id, { signal }).catch(() => null);
{ path: 'users/:id', component: UserPage, preload: { user } }
// in the page: this.router.preloaded().user, in the template or a computed
```

- Run after every guard, on the final URL of the redirects only (a route refused or redirected preloads nothing), all at once: the keys of a route and the routes nested in it. A nested route reads what the routes above preload with its second argument: `async ({ inject }, parent) => { const { user } = await parent() as { user: User }; … }` (merged by key as `preloaded()`, the values kept included; rejected with what a preload above threw; call it as late as possible, what precedes the `await` runs in parallel).
- A route entered runs its preloads; a route kept runs them again only when the parameters of its path or of its parents' change (`/users/1` → `/users/2`), with `force: true` and with `router.refresh()`; never for a change of the fragment alone, nor of the query unless the route names it: `preloadOn: ['page', 'sort']` runs the preloads of that route again when the values of one of those keys change (all of them, in their order), `preloadOn: true` for any change of the query. Then only its preloads run: its element is kept (unlike `force`), no guard is called, the other routes keep their values. Use it for a list paginated, sorted or filtered through the query instead of loading in the page. Values kept are not loaded again.
- A throw or a rejection shows the `errorComponent` of the route or of the closest route holding it, else the one of `withErrorComponent()` (see Error pages); without any, it refuses the navigation as a guard's does (`navigate` rejects, a link reports it, a move in the history is taken back), and on the first URL it rejects `provideRoot`, the application not starting. Throw `notFound()` for a resource that does not exist; catch in the preload what the page itself can show (`null`, an empty state).
- `context.signal` aborts when another navigation supersedes this one: pass it to `fetch`.
- Back and forward run the preloads again, as any navigation. With `withPreloadCache()` next to `withPreloads()`, a route declaring `preloadKeep` keeps its values by history entry and a move back or forward to that entry reuses them while fresh: `preloadKeep: 5 * 60_000` for that many milliseconds since they were loaded (the time kept when shown again), `true` while the entry is in the history. The guards still run; a new entry (link, `navigate`, redirect), a redirected move and `refresh()` preload again, a route below one preloading again preloads again too; the first page (maybe the server's values) and an entry that showed an error page are never kept; the entries the history no longer holds are dropped. `refresh()` also forgets every entry: call it after a login or a logout, or going back shows the previous user's values. Without the feature `preloadKeep` does nothing.
- Keep-alive: with `withKeepAlive({ max: 10 })` the page of a route declaring `keepAlive: true` is set aside when a navigation leaves it and shown again by the next one to the route (link, back, forward), with its signals, fields, inner scroll and nested pages. For the same parameters of the path only; `force` creates it again. Its components run `onDisconnect`/`onConnect`, not `onDestroy`/`onInit`; effects stop meanwhile. Guards and preloads run as always; a `resource` does not reload by itself: `reload()` in `onConnect` when it must be fresh. `onDestroy` runs once the page is kept no longer (past `max`, the one left the longest ago; `dropKeptPages(router)`; created again; the component holding the outlet destroyed); close in `onDisconnect` the sockets and timers it must not hold while aside. After a login or a logout: `await router.navigate('/login'); dropKeptPages(router);`, in this order. Iframes reload, the focus is lost. For tabs chosen by class, `keepAlive` of `@@componentOutlet`; for a section of a template, `hidden` instead of `@if`.
- Loading ahead on hover is `prefetch()`/`@@prefetch` (below), which may call the preloads before the click. A page that must show at once and fill itself later loads its data itself instead.

```ts
export const isAdmin: CanActivate = async ({ inject, url, signal }) => {
  const auth = inject(AuthService);
  await auth.ready(signal);
  return auth.isAdmin() || { path: '/login', options: { query: { returnUrl: url }, replace: true } };
};

export const saveBeforeLeaving: CanDeactivate<EditorPage> = editor =>
  !editor?.dirty() || confirm('Discard the changes?');

export const routes = defineRoutes([
  { path: 'dashboard', component: AdminDashboard, canMatch: [({ inject }) => inject(AuthService).isAdmin()] },
  { path: 'dashboard', component: UserDashboard },
  { path: 'editor/:id', component: EditorPage, canDeactivate: [saveBeforeLeaving] },
  { path: 'search', component: SearchPage, canActivate: [({ query }) => query.q !== undefined || '?q=all'] },
  { path: 'beta', component: BetaPage, canMatch: [({ inject }) => inject(FLAGS).beta] },
  { path: '**', component: NotFoundPage }
]);
```

How it works on the Navigation API:

- Guards letting the navigation go at once (no promise, no redirect): it is intercepted as without guards, one `navigate` event. A refusal or a redirect at once prevents it, the redirect issued as a navigation of its own.
- A guard answering with a promise: the router prevents the navigation (back and forward excepted), so the URL and the history do not change while the guards run and no entry is added when they refuse; once allowed it issues the navigation again (same URL, `replace`, `data`, or the redirect). The navigation issued again is one of the script: its `sourceElement` and `userInitiated` are lost.
- A back or forward is never prevented (WebKit loses its place in the history, Firefox joins the move asked again to the one prevented): the address bar shows the target while the guards run; refused, or its guarding ended by `cancel()`, `refresh()` or another navigation refused, the router takes it back (traverses to the entry shown, or replaces the entry when that one is gone); redirected, it replaces the entry with the redirect target. Ended by a file downloaded meanwhile, it leaves its URL in the address bar until the next navigation: the browser does not tell a download from a document loading.
- The first URL is guarded too (`navigationType: 'initial'`, `from` being `/`): refused, it shows no route (prefer a redirect, to a login page or `/`) and the next navigation to it, `navigate` included, asks its guards again; redirected, it replaces the entry; a guard throwing rejects the promise of `provideRoot`.
- Moving back to the document from another one never shows a page a `canMatch` or `canActivate` guard let in from the back/forward cache: the router loads the document again, hidden meanwhile, so a logout made by the server holds. Nothing to write for it.
- Leaving the document (an URL typed, a link to another site, closing the tab) is not a navigation of the router and calls no guard: warn about unsaved changes with a `beforeunload` listener of the page, next to the `canDeactivate`: added only while there are changes (a permanent one keeps the page out of the back/forward cache) and removed in `onDestroy`, its handler calling `event.preventDefault()` and nothing else (the browser shows its own text):

```ts
private readonly _warn = (event: BeforeUnloadEvent): void => event.preventDefault();
public onInit(): void {
  this.effect(() => this.dirty() ? addEventListener('beforeunload', this._warn) : removeEventListener('beforeunload', this._warn));
}
public onDestroy(): void { removeEventListener('beforeunload', this._warn); }
```

### provideRouter, the features (with…), ROUTES

```ts
provideRouter(routes: readonly Route[], ...features: readonly RouterFeature[]): readonly Provider[]
withGuards(): RouterFeature                                   // canMatch/canActivate/canDeactivate, redirectTo
withPreloads(): RouterFeature                                 // preload, router.refresh(), the preloads of prefetch(); it includes withGuards()
withAnnouncer(): RouterFeature                                // live region announcing the pages
withFocus(target?: string | (() => Element | null | undefined)): RouterFeature   // the focus to an element of the page shown ('h1' by default) instead of the body
withErrorComponent(errorComponent: CustomElementConstructor, options?: { title?: string | RouteTitle }): RouterFeature // the error page of the routes declaring none, and the title of the error pages without errorTitle
withTitle(title: (title: string) => string): RouterFeature    // document.title of the routes' title: title => `${title} · Shop`
withGuardTrace(report?: (trace: GuardTrace) => void): RouterFeature // development: what each guard and preload answers ({ kind, route, path, name, url, result, error, duration }), console.debug by default; give it under import.meta.env.DEV
withHead(head: (context: HeadContext) => PageHead | undefined, options?: { origin?: string }): RouterFeature // lang, links, metas, JSON-LD of each page (below)
withViewTransitions(options?: { readonly onDemand?: boolean }): RouterFeature // every navigation, or only the ones asking (onDemand)
withChunkReload(): RouterFeature                              // a lazy route failing to load (a deployment removed its file) loads the document at the destination; not for the first URL nor offline
withPreloadCache(): RouterFeature                             // with withPreloads(): the values of the routes declaring preloadKeep reused by back/forward to their history entry (see Preloads)
withKeepAlive(options?: { readonly max?: number }): RouterFeature  // the pages of the routes declaring keepAlive set aside when left, 10 at most by default (see Preloads)
dropKeptPages(router: Router): void                                // destroys them: after the navigation of a login or a logout
withRouteProviders(): RouterFeature                           // the providers of the routes: an injector per route declaring providers (see Route providers)
withBases(bases: Readonly<Record<string, string>>, enter?: (key: string, base: string) => void | Promise<void>): RouterFeature // one application under several bases, changed in place (see Bases)
withServerPaths(...paths: readonly string[]): RouterFeature   // paths the server answers ('logout', 'auth/**'): loaded as documents, never routed, by a redirect too
const ROUTES: DIToken<readonly Route[]>
```

The table is a constant: the server reads it once, for all the requests. Each feature is a part of the router bundled only when given (the router alone matches, navigates and scrolls), in any order, the last one winning when given twice. Three are required by what the routes, nested ones included, declare: `withGuards()` by a guard or a `redirectTo`, `withPreloads()` by a `preload`, `withRouteProviders()` by `providers`. Without it the router throws a `TypeError` when it starts, browser and server, production too (`@xaendar/router: the preloads of the routes need withPreloads() in provideRouter`), never ignoring a guard, a value the page reads or a service that would then be the root's. A `keepAlive` without `withKeepAlive()` and a `preloadKeep` without `withPreloadCache()` do nothing: the dev server warns in the console as the router starts. `withPreloads()` includes `withGuards()`: give the latter alone for routes with guards and redirects and no preload, whose application then bundles nothing of the preloads. Give `withAnnouncer()` in every application not announcing its pages itself. `main.ts` and the server entry give the same features. There is no options object: `provideRouter(routes, { … })` no longer exists.

The providers of the root: the table (`ROUTES`), what the features give, the `Router` class (extended by the features), and an initializer starting it, whose promise `provideRoot` returns (the routes of the current URL loaded). `xd generate page <name> --route <path>` adds a page and its lazy route to the table (printed for you to place when the path holds `:name` or `**`), `xd generate guard <name>` writes a guard and its spec. `xd new <name> --routing` writes this set-up (`src/app.routes.ts`, `bootstrap.ts`, a page in `src/pages`, the outlet in the root template and in the `customElements` of `xaendar.json`; with `--ssr`, the `entry-server.ts` below and `"prerender": true`). Spread into the single `provideRoot` call, awaited before importing the shell:

```ts
loadSignals();
await provideRoot([...provideRouter(routes, withGuards(), withAnnouncer()), CartService]);
defineRouterOutlet();
await import('./shell/app-shell.xd.component');
```

### Route providers

```ts
const loaded: CanActivate = async ({ inject }) => { await inject(AdminStore).load(); return true; };
export const routes = defineRoutes([
  { path: 'admin', providers: [AdminStore], canActivate: [loaded], children: [   // no component: shared by users and settings
    { path: 'users', component: UsersPage },                                    // @Inject(AdminStore) public accessor store!: AdminStore;
    { path: 'settings', component: SettingsPage }
  ] }
]);
await provideRoot(provideRouter(routes, withGuards(), withRouteProviders()));
```

- `withRouteProviders()` gives each route declaring `providers` (written as in `@Provide`: classes, `{ token, value | class | factory | existing }`) an injector out of the DOM (`createInjector` of `@xaendar/di`), created on demand, whose parent is the injector of the closest route above declaring providers, else the document; the outlet showing the route holds it (`provideOn`): its element, its nested routes and what they render inject the values after the providers of their own classes. A route without element shares them between its nested routes.
- Lifetime: created the first time injected, kept while the route stays matched (other parameters, another query, `refresh()`, `force`), disposed of (`[Symbol.dispose]()` of the values) once the navigation leaving it is shown, after the page left is destroyed. Unlike Angular's route injectors, nothing survives leaving the route, unless its page is kept (`keepAlive`), the values living as long: state that must, in the root. The values a refused or superseded navigation, or `prefetch()` running preloads, created live until the next page is shown. A route's values are disposed of before the ones of the routes above it, every one even when one throws (an `AggregateError` for several). With `withPreloadCache()`, the values kept for back/forward by the route and the routes below it are preloaded again once its values are disposed of. After the router is disposed of, `context.inject` of a preload resuming late throws instead of creating values.
- Guards and preloads: `context.inject` reads the route's providers, then the routes above, then the root; a `canMatch` guard the routes above only (its route is not matched yet). An error page reads the ones of the route declaring it; the one of `withErrorComponent()` none.
- Server: each request its own values, disposed of with the page; nothing transferred (the browser creates them again). A resource held by a route service is neither awaited nor transferred: data the server page needs is a `preload`. A `{ token, value }` in the table is a module constant shared by every navigation and every request: mutable state in a class or a `factory`.
- The initializers of a page class (`provideInitializer` in its `@Provide`) run before the outlet adopts the server-rendered element: they never read the route's values. The classes in `providers` are bundled with the table: a lazy page keeps its own services in its `@Provide`.

### Bases: withBases, switchBase

```ts
provideRouter(routes, withBases({ en: '/en/', it: '/it/' }, setLocale)); // setLocale of @xaendar/i18n; catalogs.bases! in its runtime mode
switchBase(router: Router, key: string, options?: SwitchBaseOptions): Promise<NavigationOutcome>
type SwitchBaseOptions = Pick<NavigateOptions, 'replace' | 'viewTransition'>
```

- `/en/users` and `/it/users` are the path `/users` of the same routes, written without the base in the table, `navigate()` and `href()`. A link, `switchBase()` or back/forward to another base is a navigation in place: guards and preloads run as for that path (none when only the base changes: elements, scroll, focus and data stay), then `enter(key, base)` is awaited, then URL, page, base and `<base href>` change together. `enter` failing leaves everything as it was. It is not called on the server (the base is `RenderOptions.base`) nor for the first URL.
- `switchBase` keeps path, query and fragment and adds a history entry (`replace: true` does not); `same-url` for the base shown (cancelling a switch in progress). `TypeError` for an unknown key or before the start.
- `router.href()` reads a signal, so links follow. Values preloaded stay when only the base changes: `router.refresh()`. It includes `withGuards()`. A CSP with `base-uri` must allow `'self'`. A URL below none of the bases is out of the application.

### Router (class)

```ts
class Router {
  readonly url: Getter<string>;                                    // '/users/42?tab=posts#bio', from the base
  readonly path: Getter<string>;                                   // '/users/42'
  readonly params: Getter<Readonly<Record<string, string>>>;       // { id: '42' }
  readonly query: Getter<Readonly<Record<string, string>>>;        // first value of each parameter
  readonly queryAll: Getter<Readonly<Record<string, readonly string[]>>>;
  readonly hash: Getter<string>;                                   // without '#'
  readonly data: Getter<unknown>;                                  // the `data` of the navigation
  readonly matches: Getter<readonly Route[]>;                      // outermost first
  readonly preloaded: Getter<Readonly<Record<string, unknown>>>;   // the preloads of the routes matched, innermost wins
  readonly navigating: Getter<PendingNavigation | null>;           // the navigation in progress
  readonly error: Getter<unknown>;                                 // what failed, while an error page shows
  readonly title: Getter<string | undefined>;                      // the title of the routes, untemplated
  start(): Promise<void> | undefined;
  navigate<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: NavigateOptions): Promise<NavigationOutcome>;
  href<const Target extends ProposedTarget>(target: RouteTarget<Target>, options?: HrefOptions): string;
  isActive<const Target extends ProposedTarget>(target: ActiveTarget<Target>, options?: { readonly exact?: boolean }): boolean;   // targets checked once the table is registered (Typed routes)
  refresh(): Promise<NavigationOutcome>;                           // the preloads again, the elements kept
  cancel(): boolean;                                               // stops the navigation guarded or preloading
  [Symbol.dispose](): void;
}
type Getter<Value> = () => Value
type NavigateOptions = HrefOptions & { readonly data?: unknown; readonly replace?: boolean; readonly force?: boolean; readonly viewTransition?: boolean; readonly scroll?: 'auto' | 'preserve' }
type HrefOptions = { readonly query?: QueryInput; readonly queryHandling?: QueryHandling }
type QueryHandling = 'replace' | 'merge' | 'preserve'
type QueryInput = Readonly<Record<string, QueryValue | readonly QueryValue[] | null | undefined>>
type QueryValue = string | number | boolean
type NavigationOutcome = 'done' | 'same-url' | 'cancelled' | 'blocked' | 'redirected' | 'error'
type PendingNavigation = { readonly url: string; readonly path: string; readonly navigationType: NavigationType | 'initial' }
```

- Inject it (`@Inject(Router) public accessor router!: Router;`) and read its getters in the template or in `computed`s: each is a `Signal.Computed` with structural equality, so a change of query never reruns what reads only `params()`.
- A form with `method="get"` (the default) submitted to a path of the application is a navigation the router takes, its fields in the query (list the path in `withServerPaths()` when the server answers it); one with `post` is left to the browser.
- `navigate(target)`: a path from the root of the application (`/users/42` or `users/42`, the base of `document.baseURI` prepended), a path starting with `./` or `../` resolved from the current path as a link's `href` is, the last segment replaced (at `/users/42/profile`: `./posts` → `/users/42/posts`, `../43` → `/users/43`; never a child of the current page: at `/users/42`, `./edit` is `/users/edit`; in a guard, from the URL guarded; `href('./posts')` and `isActive('./posts')` read the path, so their bindings follow it), or `?…`/`#…` resolved against the current URL (until the first page is shown, the one of the document). A target out of the application (an absolute URL, `\\host`, `../` out of the base) throws a `TypeError`, in `href()` too, and a route or guard redirecting to one shows the error page: a `returnTo` taken from the query can be passed as it is, and leaving the application takes `location.assign()`. The current URL is refused (`'same-url'`, a link to it too; either stops a navigation in progress to another page), except one with a fragment (`#` too), gone to again (`'done'`; still refused with `scroll: 'preserve'`), and with `force: true`, which also creates the routed elements again. `history.pushState`/`replaceState` of another script keeping the URL work as in any page (its entry and `history.state` stay, `router.data()` too). `replace` replaces the history entry. Resolves `'done'`, `'cancelled'` when another navigation supersedes it, `'blocked'` when a guard refuses it, `'redirected'` when a guard or a `redirectTo` sent it elsewhere (read `router.url()` for where), `'error'` when it shows an error page; without an `errorComponent`, rejects with the error of a `load`, with what a guard throws, or after 10 redirects (always with the error of a `canDeactivate`). Throws a `TypeError` before the router starts. A `switch` on the outcome handles all six.
- `data`: hidden data out of the URL, kept in the state of the history entry: back, forward and reloads give it again, a link or an URL typed gives `undefined`. Structured-cloneable only (no functions, no class instances).
- `queryHandling`: `replace` (default: only the target's query and `query`), `merge` (the current query, whose parameters the target and `query` replace; `null`/`undefined` removes one), `preserve` (the current query, the others ignored). Resolved before the same-URL check. While a navigation changing the query of the page shown is in progress, the current query, and the URL of a `?…`, `#…` or `./` target, are that navigation's: it ends `'cancelled'`, what it changed kept.
- `href(target, options)`: the `href` of a link (base included, no origin), made as `navigate` makes its URL.
- `isActive(target, { exact })`: whether the current path is the target or (without `exact`) below it; the query and the fragment of the target are ignored, and the target is written as it reads (`/über-uns`) or encoded, while `path()` gives the path as the browser encodes it, whatever the spelling of the URL (`/%C3%BCber-uns`, `/@me` for `/%40me`). A method reading `path()`: a binding calling it reruns on navigation; nothing is active until the first page is shown, nor on a page out of the base.
- `refresh()`: runs the preloads of the routes shown again (as a `reload` for their context and `navigating()`, which goes on telling a page still loading its lazy routes), no guard called and the elements kept, then replaces `preloaded()`: call it after a mutation instead of `navigate(url, { force: true })`, which creates the page again. `'cancelled'` when a navigation began meanwhile; rejects with what a preload throws, the page kept. `'done'` at once without `withPreloads()` or on an error page. It also drops what `prefetch()` preloaded, an error page shown included.
- `cancel()`: stops the navigation waiting for a guard or a preload (`'cancelled'`, the page staying, a back or forward taken back); `false` when there is none, for the first URL and without `withGuards()`.
- `start()`: called by `provideRouter`; throws a `TypeError` in a browser without the Navigation API, does nothing without a document. Without the Navigation API the router still reads the URL of the document first: no route matches and the outlets keep the server's page, but `href()`, `isActive()`, `path()`, `query()` and `hash()` describe the page (links keep their URLs, the base included). A first URL out of the base (the folder of `<base href>`) shows no route and runs no guard nor preload, as on the server (which answers 404).

```html
<a href="{router.href('/users')}" class.active="{router.isActive('/users')}"
   aria-current="{router.isActive('/users', { exact: true }) ? 'page' : null}">Users</a>
<p>User { router.params().id }, tab { router.query().tab ?? 'posts' }</p>
<button (click)="router.navigate('?tab=likes', { queryHandling: 'merge' })">Likes</button>
```

### queryParam: the query as a state

```ts
queryParam(router: Router, name: string): QueryParam<string | undefined>
queryParam<Value>(router: Router, name: string, options: QueryParamOptions<Value>): QueryParam<Value>   // with parse and default (or a string default alone); QueryParam<Value | undefined> with parse alone
type QueryParam<Value> = { (): Value; set(value: Value | null | undefined): Promise<NavigationOutcome>; update(change: (value: Value) => Value | null | undefined): Promise<NavigationOutcome> }
type QueryParamOptions<Value> = { parse?: (value: string) => Value; serialize?: (value: Value) => string; default?: Value; history?: 'replace' | 'push'; scroll?: 'auto' | 'preserve' }

public get page(): QueryParam<number> { return this._page ??= queryParam(this.router, 'page', { parse: Number, default: 1, history: 'push' }); }
public nextPage(): void { this.page.update(page => page + 1); }
// template: {page()} <button (click)="nextPage()">Next</button>
```

A parameter of the query the page also writes (search, page number, sort, tab): read by calling it (parsed, the default without the parameter; a binding runs again only when its value changes) and written with `set`/`update`, which navigate to the same page with that parameter changed. The writes of one task make one navigation (`search.set(value); page.set(1)`), merged into the query, the fragment kept; the default, `null` or `undefined` removes the parameter. `history: 'replace'` (default: typing is one step back) or `'push'`; `scroll: 'preserve'` (default) or `'auto'`: both count only for the parameters whose value changes (a `page.set(1)` on the first page already never pushes), and a default that is not a string needs `parse`. A `set` while the page is being left (a navigation to another path in progress) answers `cancelled`. The URL is the only state: the value read changes once the navigation is shown (a route whose `preloadOn` names the parameter loads first); a write made while another one loads keeps it, the first `set` answering `cancelled`; the ones replacing the entry navigate at once, then at most once every 60 ms with the last values (browsers refuse more than 200 navigations in 10 s), so two `await`ed `set` in a row take that long, in a spec too; for a slider whose values load data, write on `change` or through `debounced`; `update` starts from the value set last, shown or not. Create it where the router is injected (a getter caching it), never in a field initializer. Prefer it to a signal mirrored into the URL by an effect. `parse` receives what the user typed in the URL: give the default for an invalid value.

### canGoBack, back: a "Back" button

```ts
canGoBack(router: Router): boolean              // the entry before the page shown is a page of the application (not one of withServerPaths()); reactive on the history
back(router: Router, fallback: RouteTarget<Target> = '/'): boolean   // history back when canGoBack, else navigate(fallback, { replace: true }); true when it moved in the history
public get canGoBack(): boolean { return canGoBack(this.router); }
public goBack(): void { back(this.router, '/orders'); }
// template: <button (click)="goBack()">{canGoBack ? 'Back' : 'All orders'}</button>
```

Functions of the package, bundled only when imported. Never `history.back()` behind a "Back" button: a page opened from another site, a bookmark or a new tab would leave the application.

### matchedRoutes: one entry per level (breadcrumbs, tabs)

```ts
matchedRoutes(router: Router): readonly MatchedRoute[]   // outermost first; reactive on the navigations, a new list each time
type MatchedRoute = { route: Route; path: string; params: Readonly<Record<string, string>>; preloaded: Readonly<Record<string, unknown>>; title: string | undefined }
protected get crumbs() { return matchedRoutes(this.router).filter(level => level.title !== undefined); }
// params: of the level's own segments (a name repeated below keeps its value here); the function title of the route showing its error page is undefined
// template: @for (crumb of crumbs; track crumb.path) { <a @@routerLink(to="{crumb.path}" exact="{true}")>{crumb.title}</a> }
```

`path`: down to that route as the URL writes it (the `to` of a link to the level; its parent's for a route without segment); `params`: the level's and the ones above; `preloaded`: the values of that route alone; `title`: the route's own (a function gets the level's params, the query and the values preloaded down to it), `undefined` without. `router.matches()`/`title()`/`preloaded()` stay the whole page's. Empty before the first navigation and without a match.

### prefetch: loading a page before its navigation

```ts
prefetch<const Target extends ProposedTarget>(router: Router, target: RouteTarget<Target> | URL, options?: { readonly preloads?: boolean }): Promise<void>   // never rejects
```

Loads the classes of the lazy routes the URL matches (`load`, once) and, with `preloads: true` and `withPreloads()`, calls their `preload` functions as a `push` navigation from the page shown would (the routes shown keep their values). `target`: as `navigate` takes it, or a `URL` (a link's, base included). No guard is called (a `canMatch` route counts as matching, a redirect loads nothing): never `preloads` for a route whose preload relies on its guards. The values wait 30 s for a navigation to the same path and query from the same page, which takes them (still loading or not) unless it has `data`, `force` or matches other routes; a preload that failed is called again by the navigation. Nothing on the server nor before the router starts, nor for a reader saving data or on a connection as slow as 2G (`navigator.connection`, Chromium alone). On a link use `@@prefetch` of `@xaendar/router-directives` ([router-directives.md](router-directives.md)).

### Navigation in progress

`router.navigating()`: a `PendingNavigation` (`url`, `path`, `navigationType`) from the start of a navigation the router takes to its page shown (guards, preloads, lazy loading), `null` once it ends, shown, refused, failed or superseded. A navigation issued again after async guards stays the same one. For a progress bar or `aria-busy`: the previous page stays meanwhile.

```html
<main aria-busy="{router.navigating() !== null}"><xd-router-outlet></xd-router-outlet></main>
```

### Error pages, notFound

```ts
notFound(message?: string): NotFoundError          // class NotFoundError extends Error, name 'NotFoundError'
isNotFound(error: unknown): error is NotFoundError
```

- A guard (`canMatch`, `canActivate`), a preload or a `load` throwing shows the `errorComponent` of that route, else of the closest route holding it declaring one, else the one of `withErrorComponent()`: in place of the route's element (a route without `component` shows it in its children's outlet), at the URL of the navigation, which resolves `'error'`. `router.matches()` ends with the route declaring it (empty for the one of `withErrorComponent()`), `router.preloaded()` holds the values of the routes above that one only, waited for before the error page shows (one of them failing too shows its own error page), the routes nested below show nothing. For a `canMatch` guard throwing, the `canDeactivate` guards of the page left and the `canActivate` ones of the routes above are called first.
- The error page reads `router.error()` in its template, `isNotFound(router.error())` for a missing resource; a retry is `router.navigate(router.url(), { force: true })` (every navigation after an error page runs the guards and preloads again; each failure creates a new element). When the file of a lazy page failed to load, that retry works in Safari only with `withChunkReload()`, which loads the document, or with a button calling `location.reload()`: Safari never asks again for a module that failed in the same document. The router writes the error to the console (the log of the server too), unless it is the one of `notFound()`: the page needs no `console.error`.
- Without any `errorComponent`, the failure rejects as before (a link or a move in the history, which has no promise, reports it with `reportError`: the console and the `error` event of `window`); for a lazy route that cannot load, the URL, which the browser changed already, goes back to the one of the page shown (as when a link to the page shown or to a file, or one refused, stops a lazy page still loading). The error of a `canDeactivate` (the page left) always rejects; redirects in a loop use only the page of `withErrorComponent()`.
- `notFound()` is for a resource the route's parameters name and the API does not have; a path matching no route is the job of a `**` route: without one the outlets show nothing there, and the dev server warns in the console (`no route matches "/abuot"`).

```ts
const throwNotFound = (): never => { throw notFound(); };
const user: Preload<User, 'users/:id'> = async ({ params, inject, signal }) => (await inject(UserApi).get(params.id, { signal })) ?? throwNotFound();
{ path: 'users/:id', component: UserPage, errorComponent: UserErrorPage, errorTitle: 'User not available', preload: { user } }
```

### Scroll, focus, announcements

Built in: once the page shows (the outlets updated), back and forward restore the scroll (a reload is the browser's); a fragment scrolls to the element of its `id`, searched in the open shadow roots too (the browser does not look there), and gives it the focus (`tabindex="-1"` added when needed), so a skip link works; anything else goes to the top. The fragment of the first URL is scrolled to once an outlet shows the page holding its element (not after a reload or a move in the history, nor once the reader scrolled), Tab going on from it; without one the first `autofocus` element of the first page takes the focus, in every browser, unless something has it. Otherwise the focus goes to the first `autofocus` element that takes it, in the open shadow roots too (scrolled to when out of view, but for back, forward and `scroll: 'preserve'`), unless the page took it itself, else back to the document; it stays where it is while the page does (query, data or base changed): a field writing the query keeps it. A polite, visually hidden live region in `body` receives the title of the page (the routes' `title`, or the `document.title` the page set during the navigation; else the path, never the title of the page left) after each navigation changing the path or showing/leaving an error page (not the first URL, a query or a fragment); only with `withAnnouncer()`. `navigate(target, { scroll: 'preserve' })` leaves the scroll position as it is (a switch of language, a tab, a filter in the query).

Focus: by default the first `autofocus` element, else the `body`, after a navigation to another page. `withFocus()` gives it, once the page shows and without scrolling, to the first `h1` (a selector searched in the open shadow roots too, or a function; `tabindex="-1"` added when needed), only for a link or `navigate` to another page: never for the history, a fragment, the first URL nor the query alone. A page without the element gets that default. Use it with `withAnnouncer()`.

### Titles and meta

`title` of the innermost route matched declaring one, a string or a `RouteTitle` (`({ params, query, preloaded }) => string`, typed by its path as `RouteTitle<'users/:id'>`), written to `document.title` after the page's state is set, through the template of `withTitle()`; an error page takes the `errorTitle` of the route declaring its `errorComponent`, else the `title` of `withErrorComponent()`, whose function also reads `error` (unknown: `({ error }) => isNotFound(error) ? 'Not found' : 'Something went wrong'`) and every parameter of the route that failed; a page without one gets back the title the document had before the router wrote any (`index.html`'s; empty, the browser showing the URL, when the server wrote the first page's title into it), never the title of the page left, unless the page set `document.title` itself. Give every route and error page a title. `router.title()` gives it untemplated (breadcrumbs). `meta` is the application's data on a route, typed by declaration merging:

```ts
declare module '@xaendar/router' {
  interface RouteMeta { readonly breadcrumb?: string }
}
// router.matches().map(route => route.meta?.breadcrumb)
```

The function of `withHead()` gives the rest of the head after each navigation, once the title is written: `HeadContext` is the `TitleContext` plus `path`, `matches`, `origin` and `url` (the whole URL of the page without query nor fragment, for the canonical link and `og:url`; made with the `origin` option of `withHead`, else the `ssr.origin` of `xaendar.json`, else the document's in the browser and the request's on the server, which the `Host` header decides, with `http:` as its scheme in the generated servers: always declare `"origin": "https://…"` in the `ssr` of `xaendar.json` in production), `error` (the error of the error page shown, `undefined` else: give `{ name: 'robots', content: 'noindex' }` and no canonical then) and `title` (the page's title, before the template of `withTitle()`); it returns `PageHead` (`{ lang?, dir? /* 'ltr' | 'rtl' | 'auto', the dir of <html> */, links?: HeadLink[] /* { rel, href, hreflang?, as?, type?, media?, sizes?, crossorigin?, fetchpriority?, imagesrcset?, imagesizes?, integrity?, referrerpolicy?, title? } */, meta?: HeadMeta[] /* { name? | property?, content } */, jsonLd?: unknown[] /* each a <script type="application/ld+json">; list the policy xaendar#json-ld in the trusted-types of a CSP requiring Trusted Types */ }`) or `undefined` (nothing changes). In the browser `lang` goes on `<html>`, each link replaces the `<link>` of `document.head` with the same `rel` + `hreflang` (+ `href` for `preload`, `modulepreload`, `prefetch`, `preconnect`, `dns-prefetch`, `stylesheet`, which a head holds several of), the `jsonLd` values replace the JSON-LD scripts of the head, each meta the `<meta>` with the same `name` (else `property`), else it is appended; the ones written for the previous page and not given again are removed, the rest of the head (icon, charset) stays; a reused element keeps only the attributes given, as on the server, and one already holding them is not rewritten. On the server they go into the page (`ServerPage.lang/links/meta`), which `fillPageTemplate` writes into `index.html`: canonical URLs, `hreflang` alternates and Open Graph metas are then in the prerendered HTML.

```ts
provideRouter(routes, withHead(({ url, title }) => ({ lang: 'en', links: [{ rel: 'canonical', href: url }], meta: [{ property: 'og:title', content: title ?? 'Shop' }], jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebPage', url }] }), { origin: 'https://shop.example' }))
```

### View transitions

`provideRouter(routes, withViewTransitions())` animates every navigation, `navigate(target, { viewTransition })` deciding per call (`withViewTransitions({ onDemand: true })`: only the calls asking for it; without the feature nothing is animated): the state is set inside `document.startViewTransition({ update, types })` where the browser has it (never for the first URL), the router scrolling once the update is done. Types: `xd-push`, `xd-replace`, `xd-traverse`, plus `xd-back`/`xd-forward` for a move in the history:

```css
html:active-view-transition-type(xd-back)::view-transition-old(root) { animation: slide-to-right 200ms; }
```

### defineRouterOutlet, RouterOutlet, ROUTER_OUTLET_TAG

```ts
defineRouterOutlet(registry?: CustomElementRegistry): void
class RouterOutlet extends HTMLElement { depth: number }
const ROUTER_OUTLET_TAG = 'xd-router-outlet'
```

`<xd-router-outlet>`, a plain custom element: the outermost shows the outermost route matched, an outlet inside that element (its template) the nested one, and so on. It keeps its element while the route stays the same and creates it with `new Class()` for another route or a forced navigation; the element it replaces is destroyed (`onDestroy` runs: the outlet removes it as the framework does, through `Symbol.for('xaendar.removals')`). Removed with the DOM APIs, it keeps its element suspended and updates once inserted again. Call `defineRouterOutlet()` once, after `provideRouter`, and declare the tag in the `customElements` of `xaendar.json` (`"customElements": ["xd-router-outlet"]`) to write it in templates. Parameters reach the routed component through the router's signals, not inputs.

On the server, call `defineRouterOutlet()` after `loadServerDom()` (import `@xaendar/router` dynamically, like the components): `@xaendar/ssr` constructs the outlet and writes the element of its route inside it, nested outlets included. In the browser the outlet keeps that element until the router shows its first navigation, then adopts it when it is an element of the same route, starting its hydration (`Symbol.for('xaendar.hydrate')`): nothing is created again. The first navigation of the browser calls the guards again (their services start empty there), then reuses the values preloaded by the server, transferred when plain JSON nested at most 500 levels deep, for the same URL and routes: no preload runs again. Never write children inside `<xd-router-outlet>` in a template: the server would not render the route there.

## `@xaendar/router/testing`

```ts
installFakeNavigation(url?: string, state?: unknown): FakeNavigation & Disposable
class FakeNavigation { history: FakeHistoryEntry[] /* url, state, key, id? (the key when absent: push and replace give a new one, traverse and reload keep it) */; index: number; intercepted; scrolls: string[]; currentEntry; canGoBack; entries(); back();
  navigate(url, options?); reload(options?); traverse(index, cancelable = false); traverseTo(key); updateCurrentEntry({ state }); dispatch(url, init: FakeNavigateInit) /* a link: { navigationType: 'push', sourceElement } */ }
startRouter(routes, options?: { url?, base? /* the <base href>, '/en/': the first URL unless url is given */, state?, features?: RouterFeature[], providers?: unknown[] }): Promise<RouterHarness>
// RouterHarness (Disposable): router, navigation, outlet, page<E>() /* the element the outlet shows */, navigate(target, options?) /* target checked as router.navigate's */, back(), settled()
guardContext(context?: Partial<GuardContext>): GuardContext   // the context of a guard or preload called alone; path and query read from its url
preloadParent(values?: Record<string, unknown>): () => Promise<Readonly<Record<string, unknown>>>   // the second argument of a preload called alone: preload(guardContext(...), preloadParent({ user }))
checkRoutes(routes: readonly Route[]): RouteProblem[]   // { kind: 'duplicate' | 'unreachable' | 'wildcard' | 'redirect' | 'repeated' | 'parameter', path, route, by?, message }
checkLinks(routes: readonly Route[], targets: readonly string[], options?: { readonly serverPaths?: readonly string[] }): DeadLink[]   // { kind: 'unmatched' | 'not-found' | 'redirect', target, path, message }: expect(checkLinks(routes, MENU.map(item => item.to))).toEqual([])
```

`startRouter` is the whole set-up of a spec of routes in one call: the fake Navigation API on `url`, `provideRoot([...provideRouter(routes, ...features), ...providers])` and an `<xd-router-outlet>` in `body`; it resolves once the first URL is shown (guards, preloads, lazy routes, redirects), and `using app = await startRouter(...)` removes the outlet, stops the root and puts back `navigation`. `app.navigate()` and `app.back()` wait for the outlets after the navigation, `app.settled()` after one the page (a click) or the spec started itself, until `navigating()` is `null`: guards, preloads and lazy routes over; `app.page()` is the page element. Prefer it to wiring `installFakeNavigation` + `provideRoot` by hand. `guardContext({ url, params, inject, ... })` builds the `GuardContext` to call one guard or preload as a plain function: `inject` reads the document root unless given.

`checkRoutes` finds the mistakes of a table the router cannot tell, since each is a table that works: a route hidden by one before it (the same path; `users/:id` before `users/new`; anything after a `**`), a `**` followed by segments, a `redirectTo` reading a `:name` or `**` its path does not give, a segment of another router's syntax (`:id?`, `:id(\d+)`, `:rest*`, a lone `*`: names and texts here). A route with `canMatch` never hides the next ones. `xd build` and `xd start` apply the same rules to the code of the tables written with `defineRoutes`, as warnings with the file and the line (not in the editor); a computed path, a spread or a table built by a function is silent there, so the spec stays worth writing. Add `expect(checkRoutes(routes).map(problem => problem.message)).toEqual([])` to the spec of the routes of an application.

`checkLinks` checks the targets an application links to (a menu, a sitemap; as `navigate` takes them, query and fragment ignored, `?…`/`#…`/`./…` and other sites skipped) against the table as the router matches it, no guard called and the `redirectTo` followed: `unmatched` (no route), `not-found` (only the root `**` route, the page not found) or `redirect` (redirects without end). With `withServerPaths()`, give it the same paths, `checkLinks(routes, targets, { serverPaths: ['logout', 'auth/**'] })`: a link or a `redirectTo` leading to one is reported without them.

The Navigation API for the specs, in happy-dom or jsdom, which have none: `installFakeNavigation` sets it as `globalThis.navigation` (the URL of the document by default) before `provideRoot(provideRouter(routes, ...features))`; disposed (`using`), it puts back what was there. Navigations dispatch `navigate` as a browser does (intercepted, prevented, superseded); `traverse` is the back/forward button (not cancelable unless asked), `traverseTo` a script, refused with `InvalidStateError` in the task preventing a traverse, as Chromium. It never changes `location` and turns no click on a link into a navigation: navigate with `router.navigate()` or `dispatch`. `scrolls` lists the URLs whose `event.scroll()` ran, `intercepted` the options of the last interception.

## `@xaendar/router/compiler`

```ts
const routerExtension: CompilerExtension   // also the default export
```

For tools, never for an application. The package declares `"xaendar": { "compilerExtension": … }`, so a project depending on `@xaendar/router` loads it with nothing to configure; `@xaendar/compiler` is an optional peer that every `xd` project has. Import it only to build a registry in a spec (`createRegistry([routerExtension])`). See [../compiler-extensions.md](../compiler-extensions.md).

- Targets (`to` of `RouterLinkDirective` and `PrefetchDirective` of `@xaendar/router-directives`): the types (`RouteTarget`) decide what is refused, the extension writes the message; the closest path only when it is a typing mistake away. Completions leave out redirects, catch-alls and computed paths. Nothing for an unregistered table or one with a path computed at its root; a target in a branch of a conditional binding is not refused.
- Tables: the rules of `checkRoutes` as warnings, from the syntax of the file alone; the parameter missing in a `redirectTo` only for the table registered or given to `provideRouter`, since another may be nested under a route giving it.
