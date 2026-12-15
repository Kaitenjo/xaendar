# Router

## `@xaendar/router`

Router for any web component, on `@xaendar/di` and independent of `@xaendar/core`, on the Navigation API only (Baseline 2026: no History API fallback, no hash URLs, real paths). Routes are data; the router of each document is a root value of `@xaendar/di`; the URL is exposed as signals read by calling them (`router.params()`), built on the global TC39 `Signal` the application installs with `loadSignals()` first. A change of the query, the fragment, the parameters or the data keeps the routed elements; another route, or `navigate(url, { force: true })`, creates them again. Links are plain `<a href>`: the Navigation API intercepts their clicks, no directive. Not on the server yet (SSR and prerendering of routes come later): `start()` does nothing without a document.

### Route, defineRoutes

```ts
type Route = {
  readonly path: string;                                   // 'users/:id', '' (none), '**' (every segment left)
  readonly component?: CustomElementConstructor;
  readonly load?: () => Promise<CustomElementConstructor>;
  readonly children?: readonly Route[];
};
defineRoutes<const Routes extends readonly Route[]>(routes: Routes): Routes
```

The first route in the order of the table whose segments match the beginning of the path and whose nested routes match the rest wins (put `**` last). `:name` segments are decoded into `router.params()`, the innermost route winning for a name repeated. A route with `children` matches alone when no segment is left (its nested outlet empty). A route without `component` nor `load` shows nothing: its nested routes are shown by the outlet of its depth. `load` runs once, the first time a navigation matches the route: the navigation ends once loaded, the previous page staying meanwhile; a failure rejects the `navigate` and is tried again next time.

```ts
export const routes = defineRoutes([
  { path: '', component: HomePage },
  { path: 'users/:id', load: () => import('./user.page.xd.component').then(module => module.UserPage) },
  { path: 'admin', component: AdminLayout, children: [{ path: 'logs', component: LogsPage }] },
  { path: '**', component: NotFoundPage }
]);
```

### provideRouter, ROUTES

```ts
provideRouter(routes: readonly Route[]): readonly [ValueProvider<readonly Route[]>, typeof Router, InitializerProvider]
const ROUTES: DIToken<readonly Route[]>
```

The providers of the root: the table (`ROUTES`), the `Router` class, and an initializer starting it, whose promise `provideRoot` returns (the routes of the current URL loaded). Spread into the single `provideRoot` call, awaited before importing the shell:

```ts
loadSignals();
await provideRoot([...provideRouter(routes), CartService]);
defineRouterOutlet();
await import('./shell/app-shell.xd.component');
```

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
  start(): Promise<void> | undefined;
  navigate(target: string, options?: NavigateOptions): Promise<NavigationOutcome>;
  href(target: string, options?: HrefOptions): string;
  isActive(target: string, options?: { readonly exact?: boolean }): boolean;
  [Symbol.dispose](): void;
}
type Getter<Value> = () => Value
type NavigateOptions = HrefOptions & { readonly data?: unknown; readonly replace?: boolean; readonly force?: boolean }
type HrefOptions = { readonly query?: QueryInput; readonly queryHandling?: QueryHandling }
type QueryHandling = 'replace' | 'merge' | 'preserve'
type QueryInput = Readonly<Record<string, QueryValue | readonly QueryValue[] | null | undefined>>
type QueryValue = string | number | boolean
type NavigationOutcome = 'done' | 'same-url' | 'cancelled'
```

- Inject it (`@Inject(Router) public accessor router!: Router;`) and read its getters in the template or in `computed`s: each is a `Signal.Computed` with structural equality, so a change of query never reruns what reads only `params()`.
- `navigate(target)`: a path from the root of the application (`/users/42` or `users/42`, the base of `document.baseURI` prepended), or `?…`/`#…` resolved against the current URL. The current URL (path, query, fragment) is refused (`'same-url'`, a link to it too) unless `force: true`, which also creates the routed elements again. `replace` replaces the history entry. Resolves `'cancelled'` when another navigation supersedes it; rejects with the error of a `load`. Throws a `TypeError` before the router starts.
- `data`: hidden data out of the URL, kept in the state of the history entry: back, forward and reloads give it again, a link or an URL typed gives `undefined`. Structured-cloneable only (no functions, no class instances).
- `queryHandling`: `replace` (default: only the target's query and `query`), `merge` (the current query, whose parameters the target and `query` replace; `null`/`undefined` removes one), `preserve` (the current query, the others ignored). Resolved before the same-URL check.
- `href(target, options)`: the `href` of a link (base included, no origin), made as `navigate` makes its URL.
- `isActive(target, { exact })`: whether the current path is the target or (without `exact`) below it; the query and the fragment of the target are ignored. A method reading `path()`: a binding calling it reruns on navigation.
- `start()`: called by `provideRouter`; throws a `TypeError` in a browser without the Navigation API, does nothing without a document.

```html
<a href="{router.href('/users')}" class.active="{router.isActive('/users')}"
   aria-current="{router.isActive('/users', { exact: true }) ? 'page' : null}">Users</a>
<p>User { router.params().id }, tab { router.query().tab ?? 'posts' }</p>
<button (click)="router.navigate('?tab=likes', { queryHandling: 'merge' })">Likes</button>
```

### defineRouterOutlet, RouterOutlet, ROUTER_OUTLET_TAG

```ts
defineRouterOutlet(registry?: CustomElementRegistry): void
class RouterOutlet extends HTMLElement { depth: number }
const ROUTER_OUTLET_TAG = 'xd-router-outlet'
```

`<xd-router-outlet>`, a plain custom element: the outermost shows the outermost route matched, an outlet inside that element (its template) the nested one, and so on. It keeps its element while the route stays the same and creates it with `new Class()` for another route or a forced navigation; the element it replaces is destroyed (`onDestroy` runs: the outlet removes it as the framework does, through `Symbol.for('xaendar.removals')`). Removed with the DOM APIs, it keeps its element suspended and updates once inserted again. Call `defineRouterOutlet()` once, after `provideRouter`, and declare the tag in the `customElements` of `xaendar.json` (`"customElements": ["xd-router-outlet"]`) to write it in templates. Parameters reach the routed component through the router's signals, not inputs.
