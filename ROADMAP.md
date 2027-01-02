# Roadmap

What Xaendar still lacks compared with React, Angular, Vue, FAST, Stencil and Lit, written as a plan to follow across
sessions instead of a prompt passed from chat to chat. Read it at the start of any work on a new feature, and keep it
true: tick an item, or update its notes, in the same branch that implements it.

## How to work on this plan

- One item = one branch named after it (`router`, `resource-signal`, …), started from the latest `origin/main`, as
  `CLAUDE.md` says. Large items are split into the steps listed under them, one commit each.
- A new package follows the conventions of the existing ones: an entry in the root `tsconfig.json` paths, a rules file
  in `.claude/rules/packages/`, its row in the packages table of `CLAUDE.md`, a docs page in `src/docs`, the plugin
  updated as `claude-plugin.md` says, 100% coverage.
- Runtime code follows the memory rules of `core.md`, `template-runtime.md` and `di.md`, and the bundle-size rules of
  `core.md`: a feature not used costs nothing (checked by `public-api.spec.ts`), and nothing is allocated per instance
  that can be shared.
- Before designing an item, check the code again: this list was written on 2026-12-01, from `main` at `4133e25`.

## What Xaendar already has

So that no session proposes it again: components and directives (host directives, structural directives, scoped
registries, customized built-ins), signals (TC39 polyfill, `writableComputed`, `resource`, models, queries), a compiled
template language (`@if`, `@for` with `track`, `@switch`, `@let`, `@await`, `@defer`, `@try`, reusable templates,
`@import lazy`) and its extensions, DI (`@xaendar/di`), the router (`@xaendar/router`, `@@routerLink`, `@@prefetch`),
HTTP (`@xaendar/http`: `httpRequest()`, `HttpClient` with interceptors), forms (`FormAssociatedDirective`,
`FormFieldDirective`, `FieldValueDirective`, `FormStateDirective`, validators, `asyncValidator`), directives (`@@animation`, `@@sharedElement`,
`@@virtualRows`, `openDialog`, `@@class`, `@@style`, `@@innerHtml`, `@@componentOutlet`, `@@portal`, `@@rovingFocus`,
`@@typeahead`, `@@focusTrap`),
internationalization (`@xaendar/i18n`), offline applications (`@xaendar/pwa`), design tokens (`@xaendar/design-tokens`),
SSR with hydration (delayed, progressive, islands, event replay, transfer state, `@client`, static components),
prerendering, the Vite plugin, whose dev server reloads the page when a component changes, `buildLibrary` (with JSX/Vue
element types and its own manifest), the `xd` CLI, the devtools, Storybook (`@xaendar/storybook`), the ESLint rules
(`@xaendar/eslint-plugin`), the language service and the VS Code extension, sanitization and Trusted Types, component
fixtures and defer-block testing helpers (`@xaendar/core/testing`), suspension of the components removed with the DOM
APIs (as Lit, FAST and Stencil: `onDisconnect`/`onConnect`, only the framework destroys).

## Priorities

| # | Item | Peers having it | Priority | Status |
| --- | --- | --- | --- | --- |
| 1 | [Router](#1-router) | Angular, Vue, React (React Router), Stencil (router), Lit (`@lit-labs/router`) | P0 | ☑ |
| 2 | [Async data: `resource` and HTTP](#2-async-data-resource-and-http) | Angular (`resource`, `httpResource`, `HttpClient`), React (`use`, Suspense), Lit (`Task`), Vue (Suspense) | P0 | ☑ |
| 3 | [Component testing utilities](#3-component-testing-utilities) | Angular (`TestBed`, harnesses), React/Vue (Testing Library), Lit/FAST (`@open-wc/testing`), Stencil (`newSpecPage`, e2e) | P0 | ☑ |
| 4 | [Internationalization](#4-internationalization) | Angular (`@angular/localize`), Vue (vue-i18n), Lit (`@lit/localize`), FAST | P1 | ☑ |
| 5 | [Interop: Custom Elements Manifest and framework wrappers](#5-interop-custom-elements-manifest-and-framework-wrappers) | Stencil (output targets), Lit/FAST (CEM analyzer) | P1 | ☑ |
| 6 | [Streaming SSR](#6-streaming-ssr) | React (`renderToPipeableStream`), Vue, Angular (incremental hydration), Lit SSR (iterables) | P1 | ☑ |
| 7 | [Devtools](#7-devtools) | React, Vue, Angular DevTools | P1 | ☑ |
| 9 | [Signal utilities](#9-signal-utilities) | Angular (`linkedSignal`, `toSignal`), Vue (`watch`, `shallowRef`), Lit (`@lit-labs/signals`) | P2 | ☑ |
| 10 | [Transitions: View Transitions and list animations](#10-transitions-view-transitions-and-list-animations) | Vue (`<Transition>`, `<TransitionGroup>`), Angular (`animate.enter`/`leave`), React (`<ViewTransition>`) | P2 | ☑ |
| 11 | [Component dev kit: overlays and virtual lists](#11-component-dev-kit-overlays-and-virtual-lists) | Angular CDK, Lit (`@lit-labs/virtualizer`), FAST | P2 | ☑ |
| 12 | [Design tokens and theming](#12-design-tokens-and-theming) | FAST (`DesignToken`), Stencil/Lit (CSS parts and properties) | P2 | ☑ |
| 13 | [Keep-alive of views](#13-keep-alive-of-views) | Vue (`<KeepAlive>`), Angular (`RouteReuseStrategy`), React (`<Activity>`) | P3 | ☑ |
| 15 | [`xd update`](#15-xd-update) | Angular (`ng update` schematics), Stencil | P2 | ☑ |
| 16 | [Lint rules](#16-lint-rules) | Angular (`angular-eslint`), React (hooks, compiler), Vue (`eslint-plugin-vue`), Lit (`eslint-plugin-lit`) | P2 | ☑ |
| 17 | [Storybook and documentation tooling](#17-storybook-and-documentation-tooling) | every peer (Storybook framework packages) | P3 | ☑ |
| 18 | [PWA and service worker](#18-pwa-and-service-worker) | Angular (`@angular/service-worker`), Vue/React (through Vite PWA) | P3 | ☑ |

Item 8 (a global error handler) was dropped by the owner after an analysis found it superfluous, items 14 (server
functions and a full-stack meta-framework) and 19 (a UI component library) by the owner's choice: do not propose them
again. The other items keep their numbers.

Left out on purpose too: a binding writing the property of a native field (`value`, `checked`), or the property of an
element of another library. A standard syntax of the templates does what it does in HTML and nothing else; a directive
writes the property.

The backend of an application may be written in any language: Xaendar ties itself to no technology of the server, nor to
a format describing its API (OpenAPI). Keeping the types of the two sides aligned is up to the project.

P0: what an application meets at once and would otherwise rewrite by hand. P1: expected by teams choosing a framework.
P2: quality of life and ecosystem. P3: large, optional, or better left to the ecosystem.

---

## 1. Router

**Today.** `@xaendar/router` (steps below), which the docs site runs on, every page prerendered at its path.

**Missing.** Nested routes and layouts, parameters typed from the path (`/users/:id`), query and hash as signals,
lazy routes (`@import lazy` of the page module), guards and resolvers (sync and async, with redirects), link handling
(`<a>` clicks intercepted, active class, `aria-current`), scroll restoration and focus management after navigation,
the Navigation API when present (History API fallback), base href, SSR (the server renders the URL of the request,
`xd prerender` discovers routes), hydration of the active route only.

**Design** (decided with the owner, 2026-12-15).
- `@xaendar/router` depends on `@xaendar/di`, never on `core`: its state is made of the global TC39 `Signal.State` and
  `Signal.Computed` (installed by `loadSignals()`), exposed as callable getters as core's signals are.
- Routes are data (`defineRoutes`), given to the root by `provideRouter(routes, ...features)` spread into `provideRoot`; each part beyond matching and navigating is a feature bundled only when given (`withGuards()`, `withPreloads()`, `withAnnouncer()`, `withErrorComponent()`, `withTitle()`, `withHead()`, `withViewTransitions()`).
- The Navigation API only (Baseline 2026): its `navigate` event intercepts the links and back/forward,
  scroll and focus included, a reload being left to the browser; no History API fallback, no hash mode (real paths only).
- A routed component reads `router.params()`, `router.query()`, `router.data()`: a change of query or of path params
  keeps the component; another route, or `navigate(url, { force: true })`, creates it again. The same URL is refused
  unless `force`. Hidden data travels in the state of the history entry (`navigate(url, { data })`, structured-cloneable,
  kept by back/forward and reloads). Query handling: `replace` (default), `merge`, `preserve`.
- `<xd-router-outlet>` is a plain custom element (`defineRouterOutlet()`), nested outlets found through DI; it destroys
  the page it removes through `Symbol.for('xaendar.removals')`, read by core's `isFrameworkRemoval()`.

**Steps.**
1. ☑ Design note (above).
2. ☑ Package `@xaendar/router` (browser, depends on `di`): matcher, `Router` provided through `@xaendar/di`, signals
   `url`, `path`, `params`, `query`, `hash`, `data`.
3. ☑ Outlet: `<xd-router-outlet>`, nested outlets, lazy routes (`load`).
4. ☑ Links: the `navigate` event of the Navigation API, `router.isActive()` for the active class and `aria-current`;
   `@@routerLink` of `@xaendar/router-directives` (a library of its own, peer of core and router) writing them.
5. ☑ Guards and redirects: `canMatch`, `canActivate`, `canDeactivate` (functions, sync or async, answering
   `true`, `false` or a redirect, the services of the root through `context.inject`), `redirectTo`, the outcomes
   `blocked` and `redirected`. A navigation an async guard holds is prevented then issued again; a back or forward is
   guarded while its URL shows, then taken back when refused. Resolvers ☑ as the blocking `preload` of a route (`router.preloaded()`, run
   again when the parameters of its path change, with `force` and `refresh()`). Dropped: binding the values of the route
   to the inputs of the pages automatically (Angular's `withComponentInputBinding`): the router cannot tell the
   inputs of any custom element without reading core's metadata; if needed, an explicit mapping per route
   (`inputs: ({ params, query, preloaded }) => ({ … })`). Later: the non-blocking variant (a page showing at once,
   its data arriving) with item 2 (`resource`); a `precommitHandler` path where the browser has it (one `navigate`
   event, the URL deferred natively).
   ☑ The navigation state and the page around it: `router.navigating()` while guards, preloads and lazy routes run;
   error pages (`errorComponent` per route, the innermost winning, or `withErrorComponent()`; `router.error()`,
   the outcome `error`, `notFound()`); scrolling after the outlets update (restored on back and forward, a
   fragment found in the open shadow roots too) and a polite live region announcing the pages; `title` per route
   (`router.title()`, the `title` template of the options) and `meta` typed by `RouteMeta`; view transitions
   (`withViewTransitions()`, per call `viewTransition`, types `xd-<navigationType>` and `xd-back`/`xd-forward`).
   Queued, after the owner's review: the query as a typed schema; a contract with the routed elements
   through `Symbol.for` keys for entering and leaving without depending on core.
6. ☑ SSR and prerendering: `renderPage(App, inputs, { url, base })` of `@xaendar/ssr` gives the page to the router
   of its document (`Symbol.for('xaendar.page')`), which runs the guards and preloads with the page's signal and sets
   its `status` (302 and `location` for a redirect, 403, 404, 500, `ViewRoute.status`) and `title`; the outlet writes
   its route on the server (`Symbol.for('xaendar.serverContent')`) and adopts it in the browser, starting its
   hydration (`Symbol.for('xaendar.hydrate')`); the match and the preloads go in the transfer state, reused by the
   first navigation; the dev server, the generated `server.ts` and `xd prerender` answer the status, redirect and
   title (`RenderedPage`), and `"prerender": true` reads the `routes` the entry exports, with `prerenderParams`,
   redirect pages and `404.html`.
7. ☑ The docs site on it: `/<lang>/<page>` URLs, every page prerendered in its language (`prerenderParams`, the
   symbols of the API reference included, `404.html`), its texts loaded by `canMatch` guards, its head from
   `withHead()` (with `lang`, links and metas written into `RenderedPage` by `fillPageTemplate`), the switch of
   language keeping the scroll (`scroll: 'preserve'`), its specs on `@xaendar/router/testing`, the links of old
   (`#/…`) and `/` redirected by an inline script, Cloudflare serving the paths (`drop-trailing-slash`, `404-page`).
   The mini-router page `patterns/routing` is removed.

8. ☑ What a comparison with the routers of the other frameworks left (2026-12-18), by priority; each one a feature
   or a field read only by the feature it belongs to, nothing added to the base class unless stated:
   - **High.** ☑ Preloads depending on the query (`preloadOn` of a route: the keys its preloads read, or `true`, run
     again when they change, its element kept and no guard called). ☑ Running the
     preloads again in place after a mutation, the elements kept (`router.refresh()`). ☑ The request on the server (cookies
     and headers reaching the guards and preloads through `renderPage` and the `GuardContext`, with the generated
     `entry-server.ts` and `server.ts`: `provideRoot` runs once per process, so no provider is per request); ☑ a
     redirect out of the application as an explicit command of a guard (SSO, OAuth: never a string, which `_resolve`
     keeps refusing, a 302 on the server); ☑ the query as a writable state (`queryParam`, a function over `navigate`: updates of one
     task merged, defaults left out, parsing, `replace` keeping the scroll).
   - **Medium, small.** ☑ Paths of the base left to the server (`withServerPaths()`: `/logout`,
     `/auth/callback`, which show the page not found today unless the application has a `<base href>`); ☑ relative
     targets (`./`, `../`) for a layout that does not know its prefix; ☑ the rest of a `**` as a parameter, usable in
     `redirectTo`; ☑ the status of a redirect on the server (301, 308); ☑ response headers per route; ☑ cancelling the navigation in progress
     (`router.cancel()`); ☑ a lazy chunk gone after a deployment loading the document again (`withChunkReload()`); ☑ the title of a route
     without one and of an error page (the document's own, never the previous page's); ☑ the fragment of the first URL in an
     application not rendered on the server; ☑ the active state of `@@routerLink` by query or fragment (`matchQuery`); ☑ unsaved
     changes when the tab closes (a recipe over `beforeunload` in the guide and the plugin); a richer head (☑ `dir`, ☑ the error given to `withHead()` for the `robots` of an error page, ☑ JSON-LD,
     ☑ `rel=preload` and the other attributes of a link, ☑ absolute URLs without writing the origin: `origin` and `url`); ☑ the history as signals
     (`canGoBack(router)` within the base, `back(router, fallback)`).
   - **Out of the runtime.** ☑ Checking the table (`checkRoutes` of `@xaendar/router/testing`: routes no path reaches after a
     `**` or a `:name`, the same path twice, a `redirectTo` reading what its path does not give, a `:id?`, a `:id(\d+)` or a `*` of another router; the build and the dev server
     warn of the same in a `defineRoutes` table, through the compiler extension of the router); ☑ `xd generate page` (the component and its route in the table) and `xd generate guard`, and
     routing in `xd new` (`--routing`); ☑ a redirect manifest for the host (`ssr.redirects`) and a sitemap (`ssr.sitemap`) from `xd prerender`; ☑ a testing harness over
     `FakeNavigation` (`startRouter`: the routes mounted with their providers, navigating and waiting; `guardContext` for the spec of a
     guard); ☑ a recipe for the language prefix (the Router guide of the site, the Routing patterns of the plugin: no helper, a
     `:lang` route, a guard and `withHead` are enough); ☑ a trace of
     what the guards decide (`withGuardTrace()`).
   - **Left out**, with what an application writes instead: a syntax for optional, checked and converted parameters, which
     would weigh on the matcher every application has (a nested route `:id`, a `canMatch` guard, a `Number(…)`); named, auxiliary, parallel and intercepted outlets (a
     query parameter and an `@if`); lazy nested tables (the table is small data, a guard or a preload imports its
     code, and the prerender and the transfer state read the whole table); navigation events and global guards (an
     effect on `router.url()`, `navigating()`, `error()`, the events of the Navigation API, a guard on the root
     route); ranking by specificity, case-insensitive matching, a trailing slash policy (the host, or a canonical
     link), several routers per document, the scroll of inner containers.
9. ☑ What the features added since (prefetch, `matchedRoutes`, `withFocus`, the response of the server) left:
   - ☑ Typed routes, types only: the application registers its table (`interface Register`, written by
     `xd new --routing`), `navigate`, `href`, `prefetch`, `back`, `isActive` and the `to` of `@@routerLink` and
     `@@prefetch` refuse a target no route matches (`RouteTarget`), and `RouteParams<Path>` types the `params` of the
     guards, preloads and titles typed with the path of their route. The compiler checks a static value as its literal
     and infers a `const` type parameter from it, nothing of the router in it: the readable error with the closest path, the
     completion of the paths, hover and go to definition come from the compiler extension of `@xaendar/router`
     (`@xaendar/router/compiler`, item 4); in a `.ts` file the types propose the paths without parameters (`ProposedTarget`).
   - ☑ `providers` of a route: `withRouteProviders()` gives each route declaring `providers` an injector out of the
     DOM (`createInjector` of `@xaendar/di`), linked to the outlet showing it (`provideOn`) and read by its guards and
     preloads (`canMatch` the routes above only); its values live while the route stays matched and are disposed of
     once the navigation leaving it is shown; nothing transferred, each request its own on the server.
   - ☑ The values preloaded kept for a move in the history (back, forward) instead of preloaded again:
     `withPreloadCache()` keeps the values of the routes declaring `preloadKeep` (milliseconds since loaded, or `true`
     while the entry is in the history) by history entry; the guards still run, a new entry and `refresh()`
     preload again, `refresh()` forgetting every entry.
   - ☑ The title of the error pages: `errorTitle` of a route, `title` of `withErrorComponent()`, whose function reads the
     error too, through `withTitle()` on the server and in the browser.
   - ☑ The generated `server.ts` serving the pages `xd prerender` wrote before rendering the others: `xd build` keeps
     the template apart (`dist/server/index.html`), `xd prerender` lists the pages it wrote with their status and
     headers (`dist/server/prerendered.json`, `Set-Cookie` left out), and the server answers those at their exact path.

**Done when.** The docs site runs on it, SSR included, and an unused router costs nothing to `core`.

## 2. Async data: `resource` and HTTP

**Today.** `resource()` in `@xaendar/reactivity`, the `@await` block, the server waiting for the resources of each
component and transferring them, `whenStable` waiting for them, and `@xaendar/http` (steps below).

**Missing.** A `resource(params, loader)` signal: re-runs the loader when the signals of `params` change, aborts the
previous request (`AbortSignal`), exposes `value`, `status`, `error`, `isLoading`, `reload()`, `set()` for optimistic
updates. A template block waiting for pending resources (`@await`, or `@defer` with a `@loading` tied to resources),
comparable to Suspense. On the server: `renderToString` awaiting the resources of the page and serializing them into
the transfer state, so hydration does not fetch again. Optionally a thin fetch helper (`httpRequest()`) with
interceptors provided through DI.

**Design** (decided with the owner, 2026-12-20, from `audit-fixes` at `c61d5d25`).
- Today the server awaits only the root initializers, the components waiting for their injectors and the async
  structural directives; effects never run there (components are never connected), and the transfer state is
  serialized before any component code runs. `core` does not depend on `di`.
- `resource(params, loader, { owner, key, equals, defaultValue, keepValue })` in `@xaendar/reactivity`: a callable getter as
  `signal` (`user()` is the value, `T | undefined`), its methods on one shared prototype (`status()`, `error()`,
  `isLoading()`, `hasValue()`, `reload()`, `set()`, `update()`, `asReadonly()`, `[Symbol.dispose]()`), one node per
  resource (a version `Signal.State` with plain fields beside it). `resource` and `Resource` join the compiler's
  `SIGNAL_EXPORTS`, so `@if (user())` narrows. Statuses as Angular's: `idle` (params `undefined`, no load),
  `loading`, `reloading` (the previous value kept), `resolved`, `error` (`user()` keeps the last value or the
  default, the error in `error()`), `local` (`set`/`update`, aborting the load in progress). The loader gets
  `{ params, abortSignal }` (no `previous`: a value in the loader's parameter fixed its type at `unknown` before
  its return was read; during a `reload()` the loader may read the resource, which keeps its value); a result of a run superseded, aborted or disposed is dropped, a synchronous
  throw is an `error`.
- With `owner` (a component or a directive, typed structurally, neither class imported) the resource runs through
  `owner.effect()`: it starts at the connection, inputs set, before `onInit` (a field initializer works, a clone
  loads nothing), aborts when the owner is destroyed, keeps loading when it is suspended and loads again at its
  resumption only for other params; created again after a framework removal, it does not load for the same params
  once `resolved`. `owner` is required: with `null` it lives until `[Symbol.dispose]()`, as `effect()`.
- On the server: an optional member of `_ComponentRuntime` only the server runtime gives (as `createComponent`), so
  the browser bundles none of it. A resource with an owner starts after the inputs are bound and before `onInit`
  (the ones `onInit` creates too), and the server awaits their first runs before writing the component's shadow root
  (as a component waiting for its injectors): the HTML is the first render of the browser, whatever reads the
  resources. What still loads when the page ends (written, failed, or its signal aborted) is aborted. A resource
  with `owner: null` stays `idle` on the server (the effects run nothing there), and one owned by a directive or a plain
  object never starts.
- Transfer: only for a resource with a `key` (a string or a function of the params), in a second
  `data-xd-state` script under `xaendar.resource` (key → `[value]`, or `[value, message]` for an error), written
  once the async parts are settled; `state` may not use that key. The key names the params, which are not written:
  in the browser the first run of a resource whose component hydrates the server's HTML reads the entry of its key,
  synchronously, under `HYDRATION`, and starts `resolved` (or `error`) without calling the loader; a component created
  in the browser loads its own. A value the transfer state cannot carry, or a key two resources give with other
  values, warns and leaves the key out, never failing the page: every resource giving it loads again. The resources
  of a `@try` content replaced by its `@catch` transfer nothing.
- `@await (a, b) { … } @loading { … } @error (e) { … }`: the resources listed explicitly (the compiler has no types;
  an implicit Suspense would render twice), compiled as a variant of `@if` (as `@switch`): `@error` when one is in
  `error`, `@loading` when one is `loading` (or `reloading` without a value), else the content when every one
  `hasValue()` (`reloading` with a value and `local` keep it: a `reload()` keeps the content), else nothing, each
  resource narrowed in it. N.B. Changed while implementing it: a value `undefined` (`idle` without a
  `defaultValue`) selects nothing instead of the content, which the narrowing through `hasValue()` could not type. `@loading (after; minimum)`
  refused at first. `@try` does not catch the errors of resources; without `@error`, `reportError`, as `@defer`.
- `@xaendar/http` (peers `di` and `reactivity`; `core` at first, before the signals had their own package): `provideHttp(...features)`,
  `withInterceptors([...])` (functions `(request, next, context)`, `context.inject` bound to the document as the
  guards'), `httpRequest(source, options)` giving a `resource`. On the server it forwards the cookies and the language of
  the request to its own origin only (or an explicit list), resolves relative URLs against the request's origin or `ssr.origin`,
  aborts with the page, and transfers the responses keyed by method, URL, credentials, headers and body, the ones to
  a request carrying the cookies of the page only when no cache may give the page to others.

**Steps.** One commit each, on `audit-fixes`.
1. ☑ Design note (above).
2. ☑ `resource` in core: the signal, the owner, the narrowing of the compiler, the bundle cases, the `async-data`
   page and its examples (`'ready'` becoming `'resolved'`), the API pages, the plugin.
3. ☑ The server wait per component and the transfer state of resources (core, ssr).
4. ☑ Testing: `whenStable` and `createFixture` waiting for the resources loading (a registry for the tests only).
5. ☑ The `@await` block: compiler, ssr-compiler (`_ssrAwait`), core, the language service, the grammar, the plugin.
6. ☑ `@xaendar/http`: `httpRequest()`, `HttpClient` (a root class, no provider needed), `provideHttp` with
   `withInterceptors`, `withServerOrigin`, `withForwardedCookies`, `withSharedRequests`. N.B. Changed while implementing it: outside the
   development server the server resolves relative URLs against `ssr.origin` or `withServerOrigin()` only, never the
   origin of the request, which its `Host` header names (anyone writes it: the server would call that host with the
   cookies of the user); only the development server, told by its mark on `globalThis` and not by the mode of the build,
   uses the request's. The transfer leaves out a request carrying the cookies of the page when the
   `Cache-Control` of the page lets a cache share it, an answer saying it depends on the cookies when the server cannot
   know the visitor's (a prerendered page, a link of another site) or on a language its request had not, one with an
   `Authorization` or a `Cookie` of its own (an interceptor's too) and one that failed (core's `key` may give
   `undefined`), and with `parse` transfers only with `transfer: true` or a `key` (its value may be what JSON cannot
   carry). An `HttpError` holds its `body` read already; `reload()` goes past the HTTP cache; a request takes `cache`,
   `keepalive`, `priority` and `timeout`. The progress of an upload waits for the standard of `fetch`.

## 3. Component testing utilities

**Done.** `@xaendar/core/testing` exports `createFixture` (inputs bound to signals and changed by `setInputs`,
events listened to, `providers` replacing the services of `@xaendar/di` for the component and its subtree, `provideHttp` included,
`query`/`queryAll` in the shadow root, `destroy` and `using`),
`destroyFixtures` for an `afterEach`, `whenStable` (immune to fake timers); `xd generate component` writes a spec
using it; the API pages, the CLI page, the plugin's `test` skill and the docs-demo spec of the site use it. The
`tools/testing` guide page of the site (Developer tools, after Build): running `xd test`, a component spec (a real
example the site's specs run), `whenStable`, services, async data with a fake `provideHttp(withInterceptors([…]))`,
`@defer`, routing with `startRouter`, the edge cases of happy-dom and a summary linking the API pages; the CLI page,
the API pages and the guides of the router, `@defer`, async data and DI link to it. Vitest browser mode under
`xd test` (the setup module loaded by its path, `@xaendar/signals` optimized first when installed, the overlay of
Vite kept off the page of the specs, the attachments in `.vitest/attachments` of the project) and its recipe in the
guide's "Browser and Playwright" section and the plugin's `test` skill: the root-level `test.browser` block of
`vite.config.ts`, `userEvent`/`page` of `vitest/browser`, Playwright end to end against `xd start`, `xd preview` or
`server.ts` (`webServer`, `reuseExistingServer`, `BROWSER=none`), no component-testing adapter.

Then the user's side of a component: `press`, `tab`, `focus`, `blur`, `activeElement`, `typeText`, `clearText`,
`selectOption`, `setChecked` (events with the browser's default actions emulated: the focus moved by Tab through
the shadow roots, a click on Enter or Space, the implicit submission, `maxLength`), `getDirective`/`getDirectives`
and `fixture.directive`, `installFakeElementInternals` for the form-associated elements happy-dom lacks; the
harnesses of `@xaendar/directives/testing` (`rovingFocusHarness`, `focusTrapHarness`) and `@xaendar/forms/testing`
(`formFieldHarness`, `formHarness`), published as secondary entries, which `buildLibrary` now gives every library
(`entries` of a lib in `xaendar.json`); `@xaendar/ssr/testing` (`renderFixture`, `stripMarkers`, `hydrateFixture`,
`hydrateHtml`, `loadServerHtml`, `observeHydration`): the server output and a hydration failing on any difference
the browser finds, the specs of a project rendering on the server compiling each template for both (`&server`
module ids under Vitest, no measurable slowdown on the site's specs). The guide's sections on each, the API pages,
the plugin; the specs of the site written with the helpers. Two happy-dom bugs worked around in the runtime: a
rendered element connected twice, and `activeElement` throwing for a host focused inside another shadow root
(`deepActiveElement`, the router's focus).

**Deferred.** `xd test` forwarding file filters and Vitest options, then `--browser`; `test.projects` mixing
happy-dom, node and browser environments in one `vite.config.ts`; forcing a delayed hydration (`ssr.hydrate`,
`@hydrate`) in a spec; a `hydratePage` for a whole page with its router; an HTTP testing helper over
`provideHttp(withInterceptors([…]))`, only if the recipe of the guide proves short of it.

## 4. Internationalization

**Today.** Done: `@xaendar/i18n`, its compiler extension, `xd extract-i18n` and `xd import-i18n`, a build per locale or one
build changing language in place. The docs site keeps its own `i18n/*.json`.

**What was missing.** Messages marked in templates (an `i18n` attribute or a `@t` block) and in code, ICU plurals and selects,
extraction to XLIFF/JSON from the compiler, build-time locale bundles (one build per locale, zero runtime) and/or a
runtime mode with a locale signal, formatting pipes for numbers, dates, currencies and lists over `Intl`, `dir`/`lang`
handled with SSR, type-checking of the parameters of each message by the language service.

**Design (decided with the owner).**

- Both modes, sharing the marking and the catalogs: build-time first (one bundle per locale, the messages inlined, no
  runtime; another locale is another URL, `/it/`), then a runtime mode (one bundle, a `locale` signal changing the
  language in place, only the translated bindings rerunning; catalogs precompiled into modules loaded lazily).
- Templates mark a message with an `i18n` attribute: `<h1 i18n>Hello, {user.name}!</h1>`, its value
  `meaning|description@@id` (all optional), `i18n.title` for an attribute. The source text is the message; its id a
  hash of text and meaning unless `@@id` names it. Interpolations become named placeholders, nested elements pairs of
  placeholders a translator can move but not change.
- Plurals and selects are blocks, as `@switch`: `@plural (n) { @case (0) {…} @one {…} @other {…} }`,
  `@select (value) { @case ('a') {…} @other {…} }`, type-checked; catalogs hold them as ICU MessageFormat.
- Code marks a message with the tagged template ``msg`Hello, ${name}!` `` (`msg({ id, meaning, description })`
  optional), replaced by build-tools.
- Catalogs: flat JSON, id to ICU message, as the working format; XLIFF 2.0 exported and imported for translation
  tools. `xd extract-i18n` writes the source catalog and checks every translation (same placeholders, valid ICU);
  `i18n.missing` in `xaendar.json` makes a missing translation an error or a warning.
- A new package, `@xaendar/i18n`: the `locale` signal, `msg`, formatters over `Intl` (`formatNumber`,
  `formatCurrency`, `formatDate`, `formatRelativeTime`, `formatRelativeDate`, `formatList`, `pluralCategory`) imported in templates, as
  they have no pipes, with their `Intl` instances cached per locale and options. Nothing of it costs when unused.
- `xaendar.json`: `i18n: { sourceLocale, locales: { it: 'locale/messages.it.json' }, missing }`. The server writes
  `lang`/`dir` of `<html>`; prerender and `server.ts` serve each locale.

**Steps.** (All done: `@xaendar/i18n` with `locale`, `setLocale` and the formatters, its API page and the plugin reference; the compiler extensions, with the `i18n` attributes in the extension of `@xaendar/i18n`, and the guide Writing a compiler extension; the build-time translation of the templates and of `msg` in code; `xd extract-i18n` and `xd import-i18n`, with the `i18n` section of `xaendar.json`; one build per locale, with `xd start --locale`, `lang`/`dir`, prerender, `server.ts`, `xd preview` and `xd new --i18n`; the language service, the guide Internationalization, the API page of `@xaendar/i18n/compiler`, the error entries and the plugin of step 9; and the runtime mode.)

1. ~~`@xaendar/i18n` with the formatters and the `locale` signal~~ (useful before any translation).
2. ~~compiler: `i18n` and `i18n.<attribute>` parsed and validated, `extractMessages` (text format, placeholders, ids)~~ (done in the compiler, moved into `@xaendar/i18n/compiler` by step 3(d))
3. ~~Extensible compiler (see below): extensions registering their own lexer, parser, type-check and client and server
   generator behavior, found in the dependencies of the project; the `i18n` attribute of step 2 moves into the
   extension of `@xaendar/i18n`.~~ (done: parts (a) to (e) below, with the guide Writing a compiler extension)
4. ~~compiler extension of `@xaendar/i18n`: `@plural`, `@select` parsed, type-checked, their ids and placeholders; both
   generators writing the source message.~~ (done, see "Step 4: done" below)
5. ~~compiler and ssr-compiler writing the message of a catalog; `msg` replaced by build-tools.~~ (done: (a) the templates, (b) `msg` in code, see "Step 5 (a)" and "Step 5 (b): done" below)
6. ~~`xd extract-i18n`: JSON and XLIFF 2.0, the checks of the translations (`findConflictingMessages`).~~ (done, see "Step 6: done" below)
7. ~~One build per locale (`dist/<locale>`, base `/<locale>/`), `xd start --locale`, `lang`/`dir` on the server,
   prerender and `server.ts` per locale, `xd new --i18n`.~~ (done, see "Step 7: done" below)
8. ~~Runtime mode: bindings reading `locale`, precompiled catalogs loaded lazily, the locale of each request on the
   server (URL prefix or `Accept-Language`) and its catalog loaded before hydration.~~ (done, see "Step 8: done" below)
9. ~~Language service (completions, diagnostics of placeholders, hover with the id), the guide page and the API pages,
   the plugin.~~ (done, see "Step 9: done" below)

**Step 3: the extensible compiler (decided with the owner).** Whoever does not use `@xaendar/i18n` gets none of its
syntax: no `@plural`, no `@select`, `i18n` an ordinary attribute name. So the compiler takes extensions, and the
extension of `@xaendar/i18n` is the first. The goal is the most open compiler possible: an extension adds blocks,
attributes, even new lexer states, and the code of each stage. Keeping its client and server generators consistent is
the responsibility of the extension's developer; the compiler only checks that every node an extension registers has
all its stages.

- **Shape.** A `CompilerExtension`: `name` and `apiVersion` (checked, a mismatch fails fast), then, all optional:
  `lexer` (keywords of blocks, attribute prefixes, lexer states of its own), `parser` (one function per node),
  `typeCheck`, `clientGenerator` and `serverGenerator` (one function per node), `walk` (children, scopes and reads of
  a node), `usage` (static or interactive, for static components and the server's dependencies), `runtimeImports`
  (the helpers its generated code names, for the client's import and the server's `RUNTIME_IMPORTS`) and `editor`
  (keywords with their context, hover, definition, completions, semantic tokens, formatter layout).
- **Open tables.** Node and token types of an extension are strings (the enums stay closed); the tables of every stage
  (lexer states, parser by token, type-checker, both generators, the walker) stay and each call merges the ones of its
  extensions in. The registry is passed explicitly to `Lexer`, `Parser`, `TypeChecker`, `Generator`, `ServerGenerator`,
  `compile`, `parseTemplate` and the helpers of the editor (`getKeywordContext`, `tokenizeTolerant`, `formatTemplate`),
  never kept globally; the cache of parsed templates keys on the extensions too. Without extensions the output is the
  one of today, byte for byte.
- **One scopes function.** The ~15 exhaustive switches over the node type (`assertUniqueInNested`, `findNodeEvent`, the
  template walker, `getNestedNodes`, `variable-order`, `trigger-targets`, `server-blocks`, `deferred-modules`,
  `block-position`, `getBlockIdentifier`, `server-dependencies`, `template-usage`, the completions and the formatter
  layout) read a node's children and scopes from one function that asks the extension for unknown nodes; an unknown
  node counts as interactive.
- **Public surface.** A new entry, `@xaendar/compiler/extension`, exports what an extension needs and is private today
  (`TypeChecker`, `TypeCheckContext`, `typeCheckScope`, the line builders, `mappedExpression`, the state types of both
  generators), as `ssr-compiler` already uses it; and `@xaendar/compiler/testing`, `compileWith(extensions,
  template)`, for an extension's own specs. Every extension carries paired specs, client against server.
- **Discovery.** A dependency declares its extension in its `package.json`: `"xaendar": { "compilerExtension":
  "./compiler.js" }`; `@xaendar/i18n` does, so installing it is enough. `xaendar.json` takes `compilerExtensions`, a
  list of packages or local files, for the ones of anyone else and the ones a project writes itself (listed first; then
  the packages of Xaendar by name; a name given twice is an error; a dependency not listed runs no code). The model is `findPackageLibraries`: found from the project folder, cached on the
  `mtime` of the `package.json`; loaded once per project with `import()`, outside the synchronous compile paths, and
  the loaded list (names, versions, mtimes) is the fingerprint of every cache.
- **Consumers.** `build-tools` loads them in its `config` hook next to `findPackageLibraries`; the CLI reads the list
  of `xaendar.json`; `language-core` takes them as an argument of its analyses, loaded per project root by the
  language server. A missing or throwing extension fails the build with a diagnostic on `package.json` or
  `xaendar.json`; in the editor it is logged and skipped, the syntax then shown as errors.
- **Language server.** The bundle (`server.cjs`) loads the extensions of the user's `node_modules` as it already loads
  the user's TypeScript (`createRequire` from the project folder); a dynamic `import()` of an ES module must survive
  the bundler (to verify, else hidden from it). The server watches `package.json` and `xaendar.json`; a changed
  extension is imported again under another URL, with the modules it imports (Node never frees an imported module).
  Extensions must not import `typescript`.
- **Editor.** Keywords, hover, definition, completions, semantic tokens and layout come from the extension through the
  language server; no TextMate grammar is added for now (the static one stays, semantic tokens color the rest).
- **Order.** (a) the registry and the open tables in `compiler`, `ssr-compiler` and the helpers of the editor, with the
  `extension` and `testing` entries, a fake extension in the specs; (b) discovery and loading, in `compiler`,
  `build-tools`, the CLI and `language-core`; (c) the editor surfaces and the loading in the language server;
  (d) the `i18n` extension: `i18n` and `i18n.<attribute>` and `extractMessages` move out of the core into
  `@xaendar/i18n`, `compiler` keeps no i18n rule; (e) the rules, the plugin and the guide of writing an extension.
  **(a) done:** `ExtensionRegistry` (`createRegistry`, `defineExtension`, `EXTENSION_API_VERSION`) is an optional last
  argument of `Lexer`, `Parser`, `TypeChecker`, `Generator`, `ServerGenerator`, `compile`, `compileServer`,
  `parseTemplate`, `typeCheckTemplate(Tolerant)`, `getServerDependencies`, `getTemplateUsage`, `walkTemplate` and the
  helpers of the editor (`getKeywordContext` with `extensions` proposals, `formatTemplate`, the contexts of
  expressions, bindings and triggers). An extension declares blocks with branches the generic lexer and parser read
  (`ExtensionNode`, one `TokenType.EXTENSION` and `ASTNodeType.Extension` marker, the extension and kind carried as
  strings) or its own lexer states and parser functions; `getNodeScopes` reads what an extension node holds for every
  walk; the helpers of its generated code are imported (`runtimeImports`). The `@xaendar/compiler/extension` and
  `@xaendar/compiler/testing` (`compileWith`, `fakeExtension`) entries exist. Left to the next parts: attribute
  prefixes (`i18n.` of part d), discovery, the loading in the tools and the editor surfaces beyond the keyword proposals
  and the layout.
  **(b) done:** a package provides an extension with `"xaendar": { "compilerExtension": "./compiler.js" }` in its
  `package.json` and `xaendar.json` lists more (`compilerExtensions`: package names or paths from its folder).
  `findCompilerExtensionEntries` finds them without loading (the editor reads it for free), `loadCompilerExtensions`
  (cached by a fingerprint of name, version, file and mtime, the listed ones first, then the dependencies by name, a
  name twice an error naming both) loads them and builds the registry; a changed extension takes a new process. The
  Vite plugin loads them in its `config` hook (`XaendarPluginOptions.compilerExtensions`, filled by the CLI, also for
  `buildLibrary`) and gives the registry to every compilation, type-check, analysis of static components and manifest;
  a project with none compiles as before. `language-core` takes the registry as an optional parameter of its analyses
  and reads the list with `readCompilerExtensions`, but loads nothing: the language server loads them since part (c).
  A library's templates needing an extension on the consumer's side are out of scope.
  **(c) done:** the language server loads the extensions of the project of each template (`ProjectExtensions`: the
  folder of the nearest `package.json` with the list of the nearest `xaendar.json`, `loadCompilerExtensions`, one
  registry per project, none global) before analyzing it, and gives it to every analysis, completion and the formatting;
  a failing load is logged and the project goes on without them. The bundle keeps the dynamic `import()` of the module
  of an extension (checked on `server.cjs` and on the server of the VS Code extension with a real ESM module). The server
  watches `package.json`, `package-lock.json`, `xaendar.json` and the modules of the extensions: a change drops the
  loads and validates the open templates again; a changed module is loaded again with the ES modules it imports, or with a
  warning where Node has no `registerHooks`. The editor surfaces: the keywords of the extensions in the completions, and
  `editor.hover`, `editor.definition` and `editor.semanticTokens` (new in `ExtensionEditor`), each wrapped so that a
  throwing one is logged once and skipped. Left to (d) and (e): the `i18n` extension, the rules of writing an extension, the plugin and
  the guide.
  **(d) done:** the `i18n` attribute is out of the compiler, which keeps no i18n rule, no `ElementNode.i18n` and no
  `public-api.ts` export of it: `i18n` is again an ordinary attribute, and the name an input may have, for whoever does
  not install `@xaendar/i18n`. The API grew by one table, `CompilerExtension.element` (`ExtensionElement`): `names`
  reserves attribute names (read in lower case by the parser, unique among the extensions and the compiler's), `attributes`
  takes them out of the attributes of an element once all are read and returns the data it keeps, stored in
  `ElementNode.extensions[<extension>]` (`getElementData<T>`), and `content` checks the content of the elements that kept
  data once their children are parsed. `@xaendar/i18n/compiler` (built to `dist/compiler.js`, declared by
  `"xaendar": { "compilerExtension": "./dist/compiler.js" }`, an optional peer of `@xaendar/compiler`) holds `i18nExtension`
  (`defineExtension`, default export), `extractMessages(ast, registry?)`, `findConflictingMessages` and the types of the
  messages, with the code and the specs of step 2 moved there; the generated code, the messages and the errors are the
  same when the extension is registered, for the browser and the server. The editor adds nothing for `i18n` (no keyword
  of the core ever listed it). Left to (e): the rules of writing an extension, the guide, and the plugin skills.
  **(e) done:** the guide Writing a compiler extension (`tools/compiler-extensions`, en and it, in the Tools section of the
  site): what an extension is, the files of a working one (`compiler.ts`, the three stage functions of a block, a block with
  a lexer state of its own, an element attribute, the spec, the `package.json` and `xaendar.json` that declare it), the
  editor hooks, loading and its errors, testing and publishing, with a table of every field of `CompilerExtension`. Its
  example is executed: the files live in `src/docs/src/snippets/tools/compiler-extension` and `packages/ssr-compiler/src/guide`
  imports their spec (the site resolves no `@xaendar/compiler` alias), so the page cannot drift from the compiler. No API
  pages: `@xaendar/compiler` is not a documented package, so the page is the reference of `@xaendar/compiler/extension` and
  `/testing`; `compilerExtensions` is in the API pages of `xaendarPlugin`, `XaendarPluginOptions` and `buildLibrary`, in the
  CLI and build guides and in the language service one. The Claude plugin has `references/compiler-extensions.md`, the
  errors of loading in `errors/build.md`, `@xaendar/i18n/compiler` in `api/i18n.md` and a check of the reviewer. The rules
  (`compiler.md` is the one describing extensions; the others link to it) and the changelog (one fragment for the mechanism,
  one for the `i18n` attribute) are updated. The i18n guide page, the i18n entries of the error
  encyclopedia of the site and the API page of `@xaendar/i18n/compiler` were left for step 9, which did them.
  **After (e), done:** extensions that add no syntax: `directives` (the arguments of the directives of a package: `check`,
  `editor`, on the TypeScript project of the host), `checkModule` (the scripts of the project) and the signals of a package
  (`signalModules`, or `xaendar.signals` of its `package.json`), with `checkWith` and `checkModuleWith` for their specs.
  `@xaendar/router/compiler` uses the first two for its links and its table, `@xaendar/http` declares `httpRequest()`.

**Step 6: done.** `xd extract-i18n [--format json|xliff] [--check] [--clean]` and `xd import-i18n <file.xlf>... [--locale <tag>]`
in `@xaendar/cli`, and the `i18n` section of `xaendar.json`: `sourceLocale` (required), `locales` (language → catalog, a
`.json` path inside the project, valid tags different from the source, one file each), `source` (default
`locale/messages.<sourceLocale>.json`), `missing` (`'error' | 'warning' | 'ignore'`, default `'warning'`), unknown keys
rejected by `validateXaendarConfig`; `readI18nConfig(dir)` reads it resolved (step 7 reads it too). The catalogs are JSON
objects id → message in the format of the catalogs, sorted by id. The extraction reads the files of `tsconfig.json`:
the `templateUrl` of each component (with the extensions of the project) and the modules importing `@xaendar/i18n`; an
error of a template or a module, or an id used by different messages, is printed with its file and line and nothing is
written (a catalog missing messages would drop translations). It then writes the source catalog and checks each language
(invalid translations are always errors, missing ones follow `missing`, unused ones are warnings, `--clean` removes them),
`--check` writes nothing and fails on any file out of date (for CI), `--format xliff` writes a `<catalog>.xlf` (XLIFF 2.0:
`toXliff`/`fromXliff` of `@xaendar/i18n/compiler`, `{name}` as `<ph>`, elements as `<pc>`, a plural or a select as a unit
`xd:icu`, the meaning, description and places as notes) per language for the translators, and `import-i18n` merges them
back after `checkTranslation`. The CLI loads the `@xaendar/i18n/compiler` the project installed (optional peer, no static
dependency). Docs: the CLI page of the site (en/it), the rules of `cli` and `i18n`, the plugin (`SKILL.md`, `api/i18n.md`,
`errors/build.md`) and a changelog fragment. Left out: the error entries of the site and the i18n guide (done in step 9), the
JSON schema of `xaendar.json` (never written: see step 9) and the language-core readers of the section (step 9 reads it in `@xaendar/i18n/compiler`).

**Step 7: done.** A project with an `i18n` section in `xaendar.json` builds one bundle per locale (the source one and every
key of `locales`). `xd build` plans them (`planLocaleBuilds`): the common folder of Vite's `outDir` and `ssr.outDir`
(`dist`) holds `dist/<locale>/<the layout of dist today>` (`client`, `server`), each built through the plugin with
`i18n: { locale, catalog, missing }` (the catalog read as `extract-i18n` reads it, a missing file being empty) and the Vite
`base` `<base>/<locale>/`, one after the other, stopping at the first error, `●  it: building into … / ✔  it built` for
each, `dist/i18n.json` (`sourceLocale`, `locales`, `base`) written last; `--locale <tag>` (any case) builds one. A project
without the section builds as before, byte for byte. The router reads the `<base href>` of the page, not Vite's `base`
(and `renderPage` the `base` of its option on the server): the plugin writes `<base href>`, `lang` and `dir` into the
`index.html` of each build (`transformIndexHtml`) and defines `__XAENDAR_I18N__` (`{ locale, dir, base }`), which
`renderPage` defaults its `base`, `lang` and `dir` from and `locale` of `@xaendar/i18n` reads first (the server has no
`document`), so `formatNumber` agrees on the server and in the browser. `dir` is `new Intl.Locale(tag).getTextInfo?.().direction
?? textInfo?.direction`, else a table of the right-to-left scripts and languages. `xd start [--locale <tag>]` develops in
one locale (the source one by default), at `/`, with no prefix (documented); `--locale` without the section is an error.
`xd prerender` prerenders each locale into `dist/<locale>`, each in a process of its own (`xd prerender --locale <tag>`):
two server bundles cannot share the server DOM, whose registry throws on a tag defined twice; its pages are rendered at
`/<locale>/…`, written without the prefix, named with it in `prerendered.json`. `xd preview` and the `server.ts` of `xd new
--ssr --i18n` serve each locale under its prefix: `/` redirects (302, `Vary: Accept-Language`) to the locale of
`negotiateLocale` (new in `@xaendar/common`: the language subtag and exact tags, q-values, ties in header order, `*` and
anything unreadable the `sourceLocale`), `/it` to `/it/` (308), anything outside of a locale is a 404; `server.ts` imports
each locale's server bundle on its first request and keeps it, in a worker thread of its own for the same reason, and
keeps everything else of the generated server (files, prerendered pages, headers, the 500 fallback). `xd new --i18n`
(with `--ssr` and `--routing`) writes the section (`en`, `it`), `@xaendar/i18n`, the two empty catalogs and a root template
with an `i18n` heading and a `@plural`. Docs: the CLI and SSR deployment pages of the site (en/it), the API of
`negotiateLocale`, the rules of `cli`, `build-tools`, `i18n`, `ssr` and `common`, the plugin and a changelog fragment.
Left out: `hreflang` alternates and a sitemap per locale, the i18n guide and the site's error entries (done in step 9), the
runtime mode (8: a build per locale means a `locale` that never changes once loaded), `_redirects` of the whole site (each
locale writes its own, in its client folder), the dev server serving several prefixes.

**Step 9: done.** The language service, the guide, the API page, the error entries and the plugin of item 4.

- *Extension API (generic, `compiler.md`).* Three gaps forced additions to `CompilerExtension.editor`, none naming i18n:
  `element` (`hover`, `definition`, `semanticTokens` for the elements holding the data `element.attributes` took, which
  are no extension nodes), `attributes` (names while an attribute is typed on any element, values between the quotes of
  one: `{ name, detail?, insert?, retrigger? }`) and `diagnostics` (`{ span, message, severity }` of a template that
  compiles); the contexts carry the `registry`; the lexer helpers `getTagAttributes` and `getAttributeValueContext`
  serve the completions. `language-core` asks them (`askExtensionElements`, `getExtensionDiagnostics`,
  `getTemplateAttributeValueCompletions`) and the language server gives them the error reporter; neither knows i18n.
- *Language service of the messages* (all in `@xaendar/i18n/compiler`): completions of `i18n`, `i18n.<attribute>` (for the
  static attributes of the element) and the syntax of the value, the branches of `@plural`/`@select` still offered once;
  hover (id, message, meaning, description, placeholders, the translation in each language read from the catalogs,
  cached by mtime, omitted when unreadable); definition (the key of the id in the catalogs); semantic tokens
  (`decorator` for the markers and the block keywords); diagnostics (a message with no translation as `missing` says,
  only with the section and the catalog; an invalid translation with its problem, column and language; two messages of
  the template with one id; a warning when an explicit id's text differs from the source catalog). The conflicts are
  limited to the open template and the source catalog: the other templates are not parsed per keystroke
  (`xd extract-i18n` reports them). The catalogs are read when a template is validated, never watched: a change to a
  catalog shows at the next validation.
- *The `i18n` section for the editor*: `readProjectI18n` in `@xaendar/i18n/compiler`, a minimal copy of the CLI's
  validation (the CLI loads the package, language-core cannot depend on the CLI), with an agreement spec in the CLI
  that runs both over every kind of mistake. No JSON schema of `xaendar.json`: the repository has no schema mechanism
  for it (`$schema` is only accepted), so none was added.
- *Guide* `tools/internationalization` (en, it): why and when, the markers, plurals and selects, `msg`, the formatters
  and `locale`, the workflow, missing and invalid translations, `xd start --locale` and `xd new --i18n`, serving per
  locale, the editor, the limits, and a note for extension authors. Its files are in
  `src/docs/src/snippets/tools/internationalization` and `packages/cli/src/guide/internationalization-guide.spec.ts`
  builds a project from them (`xd extract-i18n`, its output, the XLIFF, the translated templates).
- *Error encyclopedia*: 43 entries (the `i18n` errors of the parser, the type check, the transform, `msg`, the plugin and
  the CLI), each with its page, the guide (the encyclopedia points to a page, with no anchors).
- *API pages*: `@xaendar/i18n` was complete (`pluralCategory`, `MsgOptions`, `FormatOptions`; the symbols link to the guide);
  `@xaendar/i18n/compiler` is documented as a package of its own (`api.data.ts`, `i18n-compiler.data.ts`, its exports
  except the default one), as `@xaendar/router/testing` is, since it is the public surface tools read messages with;
  `@xaendar/compiler/extension` and `/testing` stay documented by the guide Writing a compiler extension (`compiler` is not
  a documented package); `negotiateLocale` has its page in `@xaendar/common`.
- *Plugin*: `references/i18n.md` (workflow, syntax, configuration, editor, limits), linked from `SKILL.md`, whose i18n
  bits now point to it; the reviewer checks the pitfalls of a project with i18n; `server.cjs` rebuilt.

**Step 8: done.** The runtime mode, one build and one server process for every language. The decisions:

- `"mode": "runtime"` and `"url": "prefix" | "none"` of the `i18n` section choose it; the build per locale stays the default,
  its output unchanged. Marking, catalogs and checks are the same in both.
- The texts of the source language stay in the code; each other catalog is compiled at build time (`compileCatalog`, no
  parser in the browser) into a module loaded when its language is shown. The application starts with `startI18n(catalogs)`
  of `virtual:xaendar-i18n`, awaited before its modules are imported, and `setLocale` loads a catalog, then changes the
  signal, `lang` and `dir` together.
- An attribute and a `msg` become a call reading the message; the content of an element, a `@plural` and a `@select` become
  nodes a template can write, so that the generators, the hydration and the analyses know nothing of messages. The elements
  of a message are kept and moved when the language changes, as long as their parent stays the same.
- The server reads the locale of the page it renders (`RenderOptions.locale`, an `AsyncLocalStorage`), not the shared signal.
- With a prefix, the bases of the languages are one application of the router (`withBases()`, `switchBase()`), changed in
  place; with `"none"`, the server reads the `locale` cookie, else `Accept-Language`, and `Vary` says so.

The limits left open:

- An element whose parent differs between two languages is created again; a ref declared in a message is readable only in its
  element.
- The values preloaded by a route stay in the old language when only the base changes (`router.refresh()`).
- A text computed once (`msg` in a field of an instance) does not follow the language, and only the ones evaluated when a
  module is loaded are reported.
- With `ssr.staticComponents` a component showing a message or reading the locale is interactive.
- `hreflang` alternates are not written, in either mode; a build per locale has a sitemap and a `_redirects` for each.
- With `"url": "none"` only the source language is prerendered.

**Step 4: done.** `@xaendar/i18n/compiler` adds the blocks `@plural` and `@select`, which are one message each, their
branches the forms of the text, and which exist only for a project depending on the package (without it they are an
"Unknown flow-control keyword"). `@plural (count, 'meaning|description@@id') { @case (0) {…} @one {…} @other {…} }`:
`@case (<number>)` repeatable (integer or decimal, no duplicates), `@zero @one @two @few @many` once each, `@other` required;
`@select (user.gender) { @case ('female') {…} @other {…} }`: `@case ('<key>')` repeatable (letters, digits, `_`, `-`),
`@other` required. The branches are written in any order; the canonical order, which the catalogs and the generated code
use, is the cases as written, then zero, one, two, few, many, other. A branch is a message (text, interpolations and
unmarked elements; no block, `@let`, `@render`, `<template>`, `i18n` element, nor another `@plural`/`@select`), whose
edge whitespace is trimmed. The selector is checked as `number | null | undefined` (`string | null | undefined` for a
`@select`), a `@case` of a text no value of a union can be is a TypeScript error mapped onto it. Rendering, in the browser
and on the server alike: `null` and `undefined` render nothing (a `@select` too); a `@plural` renders the first `@case` whose
number is `===` the value, else the branch of `pluralCategory(value)` (the `locale` signal, so it follows `setLocale`) if the
block writes that category, else `@other`; a `@select` the `@case` whose key is `===` the value, else `@other`. The block is
rendered as a `@switch` (`_switch`, same markers, adopted on hydration, an unchanged branch never recreated). Extraction:
`extractMessages` gives one `I18nMessage` (`kind: 'plural' | 'select'`) per block, its text in ICU MessageFormat:
`{cart_count, plural, =0 {…} one {…} other {{cart_count} items, <1>{cart_total}</1>}}`, the selector the first placeholder
(named as an interpolation), the elements numbered from 1 through the whole message in canonical order, the id the `@@id`
of the second parameter else the digest of the meaning and the text. Left to the steps after: a `#` is plain text in a
branch (never the count: step 5 writes `{count}`); hover, definition and semantic tokens of the blocks were left for step 9, which did them (the
completions, the snippets and the formatting were done). The compiler API grew for it (see `compiler.md`): blocks of branches
(`body: 'branches'`, `@case` declared as a branch), branches shared by several blocks, editor contexts `{ inside }`,
`kinds` on runtime imports, `describeBranch` for extension nodes. Keywords are global to a registry, so another extension
cannot declare `@one`, `@other`, `@few`…

**Step 5 (a): done.** A template compiles with a catalog for one locale (build-time translation); step 5 stays open for (b),
`msg` in code. The compiler extension API got `CompilerExtension.transform(ast, context)`, run by `compile` and
`compileServer` (never by the type check or the editor) after parsing, on a fresh uncached parse, only for an extension
whose name is a key of the new `extensionOptions` of `CompileOptions` (and of `compileServer`, and `compileWith`), with
`context = { options, source, registry, report(warning) }` and the warnings going to `onWarning`; an error is a
`[Transform]` error with the span. `@xaendar/i18n/compiler` gives the option `{ locale, catalog?, missing? }`
(`I18nCatalogOptions`), the parser of the format of the catalogs (`parseMessage`) and `checkTranslation(source,
translation)`, and its transform rewrites the marked messages: the children of an `i18n` element, the value of an
`i18n.<attribute>`, the branches of a `@plural`/`@select` (a translation of `ru` writes `few` and `many`), the placeholders
and the elements being copies of the original nodes (span included). Every `@plural` of the build reads its categories of the
`locale` of the build (`_pluralCategory(value, { locale: 'ru' })`), the same code for the browser and the server. A
translation may drop `=N` labels and select keys of the source but never add one, writes the placeholders of the source
(each element `<N>` once, in the source's form), and is always an error when invalid; a message with no translation (or an
empty one) follows `missing` (`'warning'` by default). `build-tools` takes the option `i18n` of the plugin
(`extensionOptions['@xaendar/i18n']`; an error without the package) and shows the warnings once, from the browser's compile.
Left to the steps after: `msg` in code (5b), `xd extract-i18n` and the `i18n` section of `xaendar.json` (6), the builds per
locale, `lang`/`dir`, prerender and `server.ts` per locale (7).

**Step 5 (b): done.** `msg` marks the messages of the code. `@xaendar/i18n` exports `msg` (the tag of a template literal, the
text with the values written in; ``msg({ id, meaning, description })`…` `` gives the tag with the options, `MsgOptions`),
which never reads the `locale` signal and is tree-shakeable. The compiler extension API got
`CompilerExtension.transformModule(module, context)`, `module = { code, fileName }`, `context = { options, typescript,
report(warning) }`, returning `{ code, map? }` or `undefined`: the host gives `typescript`, so an extension never imports it.
`@xaendar/i18n/compiler` reads the `msg` of a module (`extractCodeMessages(code, fileName, typescript)`, `kind: 'code'`:
imported by name, alias or namespace, shadowing checked, the options static texts, the same format of the catalogs and the same
ids as the templates, the whitespace taken as written) and its `transformModule` replaces each with the translation of the
catalog: a template literal when the placeholders keep the order of the source, else an arrow function called at once so that
every expression is evaluated once, in the order written; a source map by `magic-string`. A missing translation follows
`missing`. `build-tools` runs the module transforms of the extensions given options on the `.ts`/`.js` modules of the
project (the warnings from the browser's environment only), composing the map with the one of the component transform
(`@jridgewell/remapping`). A plural in code is one message too, `msgPlural`,
with the text and the id of a `@plural` of the same forms; a select is a `msg` for each case. Left to the steps
after: `xd extract-i18n` (6, which reads the code with `extractCodeMessages` and reports its errors with the file and the
line), the builds per locale (7).

**Step 2: done.** (Written for the compiler; step 3(d) moved all of it into the extension of `@xaendar/i18n`
(`@xaendar/i18n/compiler`): the compiler has none of it, the data of the markers is `ElementNode.extensions['@xaendar/i18n']`.)
The parser takes `i18n` and `i18n.<attribute>` out of the attributes into the markers of the element (`I18nMarker`:
meaning, description, id, span), validated (written once, static, not in a
branch, not on a `<template>`, in lower case; content with text and only text, interpolations and unmarked elements
without structural directives; the attribute of `i18n.x` written statically with a value), so the generated code and the
type-check are those of the template without the markers. `extractMessages(ast)` gives each message its text in the
catalog format (whitespace collapsed, but in a `<pre>` or a `<textarea>`, `\`, `{`, `}`, `<` escaped, `{name}` for interpolations, `<N>…</N>` and `<N/>` for
nested elements), its placeholder table and its id (the `@@id`, else a digest of the meaning and the text);
`findConflictingMessages` lists the ids shared by different messages, for `xd extract-i18n` to report.

## 5. Interop: Custom Elements Manifest and framework wrappers

**Done.** `xd build` writes `custom-elements.json` beside `xaendar-manifest.json`, and with `"wrappers": ["angular", "vue"]`
the wrappers of the elements for Angular and Vue; `interop/` checks them in an application of each framework, in CI.

**Decided with the owner (2026-12-23).** Both manifests stay: `xaendar-manifest.json` holds what the compiler and the
editor need (aliases, generics, directives, content templates), which the Custom Elements Manifest has no place for, and
`custom-elements.json` is what the other tools read. Wrappers for Angular and Vue only: React 19 renders custom elements,
with their properties and events, on its own.

**Design.**

- Off by default, published in the package of the library (`<library>/angular`, `<library>/vue`), one module per element:
  an application loads the elements whose wrapper it imports.
- Angular: a standalone directive matching the tag, written in the format of the published libraries of Angular, so the
  build needs no Angular. Typed templates, `[(value)]` on the models, `ngModel` and `formControl` on `value` or `checked`.
- Vue: a component with typed props and events, `v-model` on the models.
- On a server the wrappers write the tag with its children and load no class: Angular SSR and Nuxt need nothing more, and
  the page *Using Xaendar with other frameworks* holds the recipe of Next.js.

A server whose pages no framework hydrates renders the components of a library with `renderToString`: the recipe is on the
same page.

**Left.** Rendering the shadow root of the components on the server of another framework.

## 6. Streaming SSR

**Today.** `renderToStream` (`@xaendar/ssr`) sends the page without waiting for the resources declared with `stream`,
the `@await`s listing them following it out of order in the same response, each put in place by a script before the
runtime is there, adopted by the component once hydrated. `streamPageTemplate` (`@xaendar/common`) writes the bytes of
the document, for Node and for the Fetch API; the generated entry and servers and `xd start` stream.

**Design.**

- Opt in per resource, never per block: a page keeps waiting for what decides its status, its head or its main content.
- The parts are the `@await`s, whose `@loading` is the placeholder: `@defer` loads modules, not data, and stays as it is.
- The browser never loads a value the server is loading: an empty entry in the transfer state makes the resource wait
  for its part, and the end of the page makes it load what never came.
- `renderPage` and `xd prerender` write whole pages.
- The head preloads the modules of the components rendered, known from the build of the browser, but the ones of a
  `@hydrate`. Early hints are a helper (`getEarlyHints`), never sent by the generated servers: they need HTTP/2 up to the
  browser.

## 7. Devtools

**Done.** `@xaendar/devtools`: the panel `xd start` adds to the page, which is a browser extension too, to load from the
package. Left: publishing it on the stores of Chrome and Firefox.

**Decided with the owner (2026-12-23).** A panel in the page first, added by `xd start` with nothing to install, then a
browser extension showing the same panel. The first version holds the component tree with the members of the selected
element (written from the panel), the graph and the updates of the signals, the providers of `@xaendar/di`, the
hydration and the render times.

**Design.**

- What reads the application lives with it: `@xaendar/core/devtools` and `@xaendar/di/devtools`, entries sharing the
  state of their package, no public API. The runtime calls the devtools through one object, under `DEV_MODE`: a build
  for production holds none of it. The writes of the signals need no hook: the agent wraps `Signal.State.prototype.set`
  while it records.
- `@xaendar/devtools` holds the **agent** (in the page: walks the DOM through the shadow roots, answers the panel,
  records; it imports neither `core` nor `di`: the module of the dev server gives it how to load the copies of the project,
  which it does once a panel connects, never before the application calls `loadSignals()`)
  and the **panel**, an application of its own in an `<iframe>`, so that neither its components nor its signals are the
  ones of the page inspected. They exchange plain messages: the extension relays the same ones.
- With the panel closed the page pays nothing but the read of the hook: the tree is walked and the updates recorded
  only while a panel listens. The mismatches of the hydration, which happen before it opens, are always kept.
- `build-tools` adds the agent to the pages of the dev server and serves the panel; `"devtools": false` in `xaendar.json`
  turns it off.

**Steps.** ☑ 1 `@xaendar/core/devtools`; ☑ 2 `@xaendar/di/devtools`; ☑ 3 the agent and its messages; ☑ 4 the panel;
☑ 5 `xd start`, the names of the signals of a module, the option; ☑ 6 the browser extension; ☑ 7 docs, plugin, a check in
real browsers (Chrome; Firefox only through the linter of its add-ons).

## 9. Signal utilities

**Done, in `@xaendar/reactivity`**, so that they serve without components:

- ☑ `watch(source | sources, callback, { owner, immediate, equals })`: explicit sources, the previous value, `onCleanup`.
- ☑ `until(source, { abortSignal })`: a promise of the first truthy value of a signal, or of what a resource loads.
- ☑ `debounced` and `throttled` signals.
- ☑ Conversions: `fromEvent` (`EventTarget`), `fromObservable` (RxJS or the native ones, without a dependency),
  `fromAsyncIterable` (generators, streams), `fromExternal` (the stores of other libraries, `ResizeObserver`).
- They follow their source only while something live reads them (`watched`/`unwatched` of the TC39 signals): no owner to
  give, no leak when a component leaves the page, nothing on the server.

**Left out, already covered:** `linkedSignal` (`writableComputed`), a signal of a `Promise` (`resource`), a store helper
(a module exporting signals, which the devtools name), `toObservable` (three lines over `watch`, in the guide).

## 10. Transitions: View Transitions and list animations

**Done, in `@xaendar/directives`.**
- `move` of `@@animation`: the rows of a `@for` slide to their new place (FLIP), with a class or a function, told by a hook
  of core right before the rows change (`_observeRows`), so a list without it measures nothing.
- `@@sharedElement(name)`: an element of a view becomes the one of the next view with the same name, in a view transition
  of the document or of the router. The browsers ignore a `view-transition-name` declared in a shadow root, so a rule of
  the document names the elements through `::part()`.
- `@if`/`@switch` changes need no wrapper: `document.startViewTransition(() => signal.set(…))` already finds the new view
  rendered. The Animations page explains it.

**Left out.** Animating the size of the rows, and the elements beside an `@if` that takes or leaves room.

## 11. Component dev kit: overlays and virtual lists

**Done.** `virtualRows` with `@@virtualRows` (fixed and measured rows, tables, `scrollTo`, every row
reached by the keys of `@@rovingFocus` and by the letters of `@@typeahead`, the first rows from the server)
and `openDialog` (a component in a modal `<dialog>`, answering with its `closed` event), in `@xaendar/directives` beside
`@@portal`, `@@focusTrap`, `@@rovingFocus` and `@@typeahead`: no package of its own. Menus and tooltips are the platform's, `popover` with
CSS anchor positioning: the Portals and overlays page explains it.

**Left out.** Drag and drop, dropped by the owner. A directive placing overlays and `@@clickOutside`, which the platform
covers in every current browser. Signals of media queries, made with `fromExternal`. Virtual grids of cards and
horizontal lists.

## 12. Design tokens and theming

**Done.** Tokens are CSS, not TypeScript: `tokens` of `xaendar.json` lists their stylesheets, which every page links, with
`light-dark()` kept as written so that a `color-scheme` on any element chooses the colors below it. The custom properties
of the whole project are checked, five warnings and no error, and the editor completes, describes, finds and corrects
them, in the stylesheets too. A library publishes its own (`tokens` in `libs`): `tokens.css`, `xaendar-manifest.json` and
`custom-elements.json`. No code reaches the browser. The page and the check are `@xaendar/design-tokens`, a package of its
own, for any project built by Vite. The Theming page explains the themes.

**Left out.** Tokens declared in TypeScript, which would weigh on the page. A palette or a scale of spaces. The
import from Figma. The type of the values, circular references, unused tokens, the names read by code
(`getPropertyValue`) or built at run time. The editor outside a Xaendar project: it reads `xaendar.json`.

## 13. Keep-alive of views

**Done.** The page of a route declaring `keepAlive: true`, with `withKeepAlive({ max })`, is taken out of the document
with the DOM APIs when it is left: suspended (`onDisconnect`), not destroyed, and shown again by the next navigation to
it with its state, its inner scroll and its nested pages. `dropKeptPages(router)` destroys them. `keepAlive` of
`@@componentOutlet` does the same for the components chosen by class (tabs). None of it is in the bundle of an
application not using it.

**Left out.** A syntax for `@if`/`@switch`: the attribute `hidden` keeps a section. `onActivate`/`onDeactivate`:
`onConnect`/`onDisconnect` are them. The state of iframes, the focus, anything across a reload of the document.

## 15. `xd update`

**Done.** `npx @xaendar/cli@latest update` sets the `@xaendar/*` packages of a project and of its libraries to the same
version and installs them with its package manager.

**Left out.** Code migrations, dropped by the owner: the projects using Xaendar are updated by hand.

## 16. Lint rules

**Done**, in two places:

- The templates, in the compiler and the language service, so that the build and the editor report them without ESLint:
  a signal or a function left without its call (error), a `{ }` beside a text in an attribute, a listener only reading a
  signal, `track $index` on rows with a field, a mistyped input or attribute, a syntax of another framework, and what keeps
  a part of the page from who does not see it or uses the keyboard (warnings).
- The TypeScript code, in `@xaendar/eslint-plugin`: `no-signal-mutation`, `no-read-after-await`, `no-write-in-computed`,
  `no-self-write`, `no-read-at-creation`, `no-uncalled-signal`, `require-untracked`, `no-unsafe-html`, `no-unsafe-url`,
  `require-owner`, `no-nested-effect`.

Left out on purpose: `@for` without `track` (it tracks the item itself), an effect bringing a signal it reads back into
its limits, ESLint in the projects of `xd new`.

## 17. Storybook and documentation tooling

**Done.** `@xaendar/storybook`, the framework package of Storybook, and `xd add storybook`: stories in TypeScript next
to the components, their `args` checked against the inputs; the components compiled as `xd start` does, with the design
tokens and the libraries of the workspace; an input changed from the panel on the component already on the screen; the
events logged with their value; a page of reference read from the sources as `custom-elements.json` is.

**Left out.** An API documentation generator for libraries: the reference page is one, and `custom-elements.json` is
there for the others. A playground compiling templates in the page: it needs the compiler in the browser.

## 18. PWA and service worker

**Done.** `@xaendar/pwa`, a package of its own any project built by Vite can use, and `xd add pwa`: a service worker
written by the build (no Workbox) storing its files, the lazy chunks included, the ones of any other type `include`
names and, the first time they are used, the ones of `lazy`, a store telling the page of a new version, the web app
manifest linked and checked, an offline page for the applications rendered on the server, one worker per language,
`"remove": true` to give it up.

**Left out.** Storing the answers of an API or the pages of a server, which may hold the data of a user; sending push
notifications and background sync, for the `src/service-worker.ts` of the project; making the icons.
