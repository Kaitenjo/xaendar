# Patterns

Idiomatic ways to cover what Xaendar leaves to the application or to packages of its own (`xd add`): dependency injection is `@xaendar/di` (api/di.md), the router `@xaendar/router` (api/router.md), requests `@xaendar/http` (api/http.md), the states and the validators of the fields `@xaendar/forms` (api/forms.md). Two-way binding (`[(x)]`) covers only the models of components and directives, not native fields.

## Shared state (a store)

A module is evaluated once per page: its signals are shared by every component importing it. Keep the writable signal private, export read-only `computed`s and the operations; templates import what they read.

```ts
// cart.store.ts
import { computed, signal } from '@xaendar/reactivity';
import type { Computed } from '@xaendar/reactivity';
import type { CartLine } from './cart-line.type';

const items = signal<CartLine[]>([]);

export const lines: Computed<CartLine[]> = computed(() => items());
export const count: Computed<number> = computed(() => items().reduce((total, line) => total + line.quantity, 0));

export function add(product: string): void {
  items.update(current => [...current, { product, quantity: 1 }]);
}
```

```html
@import { add, count } from './cart.store.ts'

<button (click)="add('Tea')">Add tea</button>
<p>{ count() } pieces</p>
```

Module state outlives the components: reset it explicitly when needed (between specs, at logout).

State belonging to a part of the page (a cart per shop, a level per tree node) is given by an element to the elements below it with `@xaendar/di` (api/di.md): the service holds signals, `@Provide` on the giving component creates one per element, `@Inject` accessors read it once connected, `disposeProviders(this)` in `onDestroy` releases what it opened. On the server each page has its own root, so root services never leak between requests, and what a page's providers created is disposed of once it is written.

## Async data

Signals hold values, not promises: load with `resource()` of `@xaendar/reactivity` (or `httpRequest()` of `@xaendar/http` for a plain HTTP request, below) and render it with `@await` (or its status with `@switch` when each state needs its own markup).

```ts
public readonly userId = signal<number | undefined>(undefined);
public readonly user = resource(
  () => this.userId(),
  ({ params, abortSignal }) => fetchUser(params, abortSignal),
  { owner: this }
);
public readonly failure = computed(() => (this.user.error() as Error | undefined)?.message);
```

```html
@await (user) {
  <p class="{user.isLoading() ? 'stale' : ''}">{ user().name }</p>   <!-- user() narrowed: no ?. -->
} @loading {
  <p>Loading…</p>
} @error (error) {
  <p>{ error instanceof Error ? error.message : 'Not available' }</p> <button (click)="user.reload()">Retry</button>
}
@if (user.status() === 'idle') { <p>Pick a user</p> }
```

The same with `@switch`, when each state needs its own markup:

```html
@switch (user.status()) {
  @case ('idle') { <p>Pick a user</p> }
  @case ('loading') { <p>Loading…</p> }
  @case ('error') { <p>{ failure() }</p> <button (click)="user.reload()">Retry</button> }
  @default { <p class="{user.isLoading() ? 'stale' : ''}">{ user()?.name }</p> }
}
```

- `params` is the only tracked part: an input, a route parameter or a signal read there loads again when it changes, the previous request aborted (pass `abortSignal` to `fetch`), a stale answer dropped. `undefined` params load nothing (`'idle'`). The loader runs untracked: the signals it reads never reload it.
- `{ owner: this }` in a field initializer: it starts once the component is connected, inputs set, before `onInit`, and is aborted when the component is destroyed. `owner` is required: `null` is for a resource a module exports, living as long as the application, never in a component.
- `reload()` loads the same params again, the value kept (`'reloading'`); `set`/`update` write a local value (`'local'`, an optimistic update) and abort the run; `'error'` keeps the last value and is retried only by `reload()` or other params; show it, as a failure read through the value alone looks like an empty one (in development the console tells it when nothing reads `status()` nor `error()`); `defaultValue` removes `undefined` from the type; `equals` for params built as a new object each time.
- Server rendering: the server starts the resources of a component with it (before `onInit`, those `onInit` creates too) and writes the component once their first loads settled. Give a resource the template renders a `key` naming its data (`` { owner: this, key: id => `user:${id}` } ``): the server writes the value (an error as its message) into the page and the browser's first run takes it without calling the loader while the component hydrates, so it hydrates on the same branch (a component created in the browser, as by a navigation, loads its own). Without `key` the browser loads again, showing `loading` over the server's HTML (a hydration mismatch). A resource with `owner: null` or owned by a directive stays `idle` on the server; the requests still running when the page is written are aborted.
- `keepValue: true` keeps the value while new params load (`'reloading'`, the content of an `@await` kept): pages of a list, results of a search, with `class.stale="{rows.isLoading()}"`. Never for a page about one thing (a user, an order), which would show one under the name of another.
- A search as the user types: `resource(() => this._query() || undefined, …, { owner: this, keepValue: true })` with `private readonly _query = debounced(this.text, 300)`: one request per pause, the previous one aborted.
- A window size, an online state, an observable, a stream, the store of another library: `fromEvent`, `fromObservable`, `fromAsyncIterable`, `fromExternal` ([api/signals.md](api/signals.md)) in a field initializer, never a listener added in `onInit` and removed in `onDestroy`.
- A plain HTTP request: `httpRequest()` of `@xaendar/http` ([api/http.md](api/http.md)), a `resource()` whose params are the request, its JSON the value, a failed status an `HttpError` whose `body` is the answer of the API read already, its interceptors given by `provideHttp(withInterceptors([...]))`. On the server it needs `ssr.origin` (or `withServerOrigin()`) for relative URLs, and transfers the value by itself, no `key` to write (the whole answer, the user's own included: `transfer: false` keeps it out of the page):
  ```ts
  public readonly page = signal(1);
  public readonly products = httpRequest<Product[]>(() => ({ url: 'api/products', params: { page: this.page() } }), { owner: this, keepValue: true, defaultValue: [] });
  ```
  ```html
  @import { HttpError } from '@xaendar/http'

  @await (products) {
    @for (product of products(); track product.id) { <li>{ product.name }</li> }
  } @loading { <p>Loading…</p> } @error (error) { <p>{ error instanceof HttpError && error.status === 404 ? 'None' : 'Not available' }</p> }
  ```
  A write (POST, PUT, DELETE) is a method of a `@ProvideIn('root')` service holding the client from a field initializer (`private readonly _http = inject(HttpClient)`, then `this._http.json(…)`: `inject(token)` throws anywhere but while a provider creates a value, so never in a method or a store function), reached by the component with `@Inject`, then `products.reload()` or `products.update(…)`.
- Without `resource()` (a request started by a click), keep the state in signals and abort the previous request yourself:
  ```ts
  public async save(): Promise<void> {
    this._controller?.abort();
    const controller = this._controller = new AbortController();
    this.status.set('loading');
    try {
      this.saved.set(await saveUser(this.form(), controller.signal));
      this.status.set('resolved');
    } catch {
      if (!controller.signal.aborted) {
        this.status.set('error');
      }
    }
  }
  ```
- The same for whatever an effect does besides reading: creating or destroying a component, writing `innerHTML`, dispatching an event with `dispatchEvent`. Custom elements run their constructor and callbacks at once, and the listeners added with `addEventListener` inside `dispatchEvent`, `focus()` or `click()`: every signal they read would rerun the effect. Read the signals first, then do the work in `untracked`. The `dispatch` of an output, the `set` of a model, `createComponent` with the `destroy` it returns, and the listeners of templates and of `@HostListener` already run untracked.
- Only the signals read before the first `await` are tracked, in effects and in async `shouldRender` alike: read them at the top.

## Forms

- A form control written as a component (a toggle, a stepper, a date picker) declares its value as a `@Model` and the form binds it with `[(value)]="field"`, `field` a signal of the form.
- To take part in a native `<form>` too (`FormData`, `required` blocking the submission, `reset()`, `<fieldset disabled>`), the component declares `FormAssociatedDirective` (`@xaendar/forms`) in its `hostDirectives`, keeps it in a field named `control` (not `form`, the native property holding the `<form>`) and calls `control.setValue(this.value)` (and `control.setValidators([...])` for its own constraints) in `onInit`; it dispatches `input` and `change` when the user changes its value. The code using any field, native or such a component, applies `@@formField(validators="{[...]}")` for Angular's states and errors, read with `@Query.ref('name', { read: FormFieldDirective })` (api/forms.md).
- Read each field with `(input)` (text) or `(change)` (select, checkbox) calling a method: `this.name.set((event.target as HTMLInputElement).value)`, or pass a ref property: `(input)="setName(field.value)"`.
- Validate with a `computed` over the field signals; show the errors after the first submit attempt.
- `<form novalidate (submit)="submit($event)">`, and `event.preventDefault()` in the method: without `novalidate` no `submit` comes while a field is invalid. When the fields have constraints or `@@formField`, the method calls `checkValidity()` of the form before sending.
- `value` and `checked` bindings are only the initial state. To write a field from the state (reset, formatting), use a directive writing the property:

```ts
@Directive({
  selector: 'appBindValue'
})
export class BindValueDirective extends CustomDirective<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> {
  @Property('')
  public accessor value!: InputSignal<string>;

  public onInit(): void {
    // The options of a select are rendered after onInit
    queueMicrotask(() => {
      this.effect(() => {
        const value = this.value();
        // Writing the same value would move the caret to the end
        if (this.element.value !== value) {
          this.element.value = value;
        }
      });
    });
  }
}
```

A field without bound value is emptied by `form.reset()`; `new FormData(form)` reads a whole form.

## Lists and CRUD

- The list is a signal holding an array, replaced at every change: `items.update(list => [...list, item])`, `list.filter(…)`, never `push` or `splice`.
- `@for (item of visible(); track item.id)`, with ids from a counter or the server: never the position or an editable field.
- Filters, sorting and totals are `computed`s over the list.
- A field that changes often can be a signal inside the item (`quantity: signal(1)`): updating it rewrites one cell, not the row.

## Routing

Use `@xaendar/router` (api/router.md): routes as data, `provideRouter(routes, ...features)` spread into `provideRoot` (`withAnnouncer()` in every application; `withGuards()` as soon as a route declares a guard or a `redirectTo`, `withPreloads()`, which includes it, as soon as one declares a `preload`, or the router throws a `TypeError` when it starts), `<xd-router-outlet>` (declared in the `customElements` of `xaendar.json`, defined with `defineRouterOutlet()`), and the routed components reading `router.params()`, `router.query()`, `router.data()` from an `@Inject(Router)` accessor.

```ts
export const routes = defineRoutes([
  { path: '', component: HomePage },
  { path: 'about', component: AboutPage },
  { path: 'users/:id', load: () => import('./user-page.xd.component').then(module => module.UserPageComponent) },
  { path: '**', component: NotFoundPage }
]);

// the targets of navigate, href, isActive, prefetch, back and @@routerLink checked against the table
declare module '@xaendar/router' {
  interface Register { readonly routes: typeof routes }
}
```

```html
@import { RouterLinkDirective } from '@xaendar/router-directives'

<nav>
  <a @@routerLink(to="/" exact="{true}" activeClass="active")>Home</a>
  <a href="{router.href('/about')}" class.active="{router.isActive('/about')}">About</a>
</nav>
<xd-router-outlet></xd-router-outlet>
```

- Links are plain `<a href>` (`router.href()` adds the base): the Navigation API intercepts them, no click listener. `@@routerLink` of `@xaendar/router-directives` writes the `href`, the active class and `aria-current` for you, and carries `data`/`replace`/`force`/`scroll="preserve"` (api/router-directives.md). Code navigates with `router.navigate(target, { data, force, replace, query, queryHandling })`.
- Free text in a path (the name of a file, a tag) goes through `encodeURIComponent`: `` router.navigate(`/files/${encodeURIComponent(name)}`) ``; `router.params()` gives it back decoded.
- An optional parameter is a nested route without element (`{ path: 'users', load, children: [{ path: ':id' }] }`), a checked one a `canMatch` guard typed `CanMatch<':id'>`: `:id?`, `:id(\d+)` and `*` are names and texts, which the build warns about.
- Typed routes (types only): register the table as above (`xd new --routing` does) and a target matching no route is a compile error (`No route matches "/user/42"`), in templates too (`<a @@routerLink(to="/user/42")>`, with the closest path: `Did you mean "/users/:id"?`), where the editor completes the paths; `xd build` and `xd start` warn about a route no path reaches; a `string` computed at runtime, `?…`, `#…` and dot segments are never checked, nor are `redirectTo` targets (`checkLinks` of `@xaendar/router/testing` in a spec). Type a guard, a preload or a `title` declared apart with the path of its route from the root, kept in a constant the route uses too: `const USER = 'users/:id'`, `Preload<User, typeof USER>`, `CanActivate<typeof USER>`, `RouteTitle<typeof USER>` read `params.id` by name. An inline guard of the table returning a call to the router gets an annotated return (`(): GuardResult => …`), or the table collapses to `any`.
- The page stays while only its query, fragment, parameters or data change: read them from the router's signals, never once in `onInit`. Another route, or `force: true`, destroys it and creates a new one: state that must survive goes in a service.
- Data that must not appear in the URL goes in `data` (structured-cloneable; kept by back, forward and reloads; absent for a link followed or an URL typed).
- Guards are plain functions in arrays on the routes (no classes, no DI decorators): `canMatch` (`false` tries the next route: two pages on one path, feature flags), `canActivate` (login, roles), `canDeactivate(element, context)` (unsaved changes, with the page shown). They answer `true`, `false`, a target string or `{ path, options }`, at once or as a promise, and reach the services of the root with `context.inject(Token)`, after an `await` too (never `inject()` of `@xaendar/di`, never the providers of an element). A route moved: `{ path: 'people/:id', redirectTo: '/users/:id' }`.
- Prefer a redirect (`'/login'`, with the URL refused in the query) to `false` for a page the user may open directly: the first URL refused shows no route. A refused navigation leaves the URL and the history as they were; `navigate` then resolves `'blocked'` (or `'redirected'`), and the code of a lazy route refused is never loaded.
- Data the page cannot show without: a `preload` on its route (`preload: { user: ({ params, inject, signal }) => … }`), with `provideRouter(routes, withPreloads())`, read in `router.preloaded()`; the navigation waits for it, the previous page staying. Catch the failures there, or the navigation is refused (and the application does not start on that URL). Data that may arrive after the page shows: loaded by the page itself.
- Services of a section (the store of `/admin`, the state of a wizard): `providers: [AdminStore]` on its route, often one without component holding the pages, with `provideRouter(routes, …, withRouteProviders())` (without it the router throws a `TypeError`; the path of a route without component shows an empty page until a nested route has `path: ''`): the pages, their nested routes and the route's guards and preloads (`context.inject`) share one instance while the route stays matched, disposed of once a page out of it is shown, never a root service living the whole session. Mutable state in a class or a `factory`, never a `{ token, value }` of the table (a module constant shared by every navigation and every request); data the server-rendered page needs in a `preload` (a route service's resource is neither awaited nor transferred); never read in the initializers of a page class (they run before the outlet adopts the server's element).
- Failures: an `errorComponent` on the route (or `withErrorComponent(ErrorPage, { title })`) shows an error page at the URL instead of refusing the navigation, titled by `errorTitle` or that `title`; it reads `router.error()` and retries with `router.navigate(router.url(), { force: true })` (add `withChunkReload()`: without it Safari never asks again for the file of a lazy page that failed to load); throw `notFound()` from a preload when the resource is missing.
- Progress and titles: `router.navigating()` for a bar or `aria-busy`; `title` on the routes (`({ preloaded }) => …`) with `withTitle(title => …)` instead of setting `document.title` in each page; `withViewTransitions()` and `:active-view-transition-type(xd-back)` for animations. Scroll restoration, fragments in shadow roots and the announcement of pages to screen readers are built in.
- Unsaved changes: a `canDeactivate` for the navigations of the router, plus a `beforeunload` listener for leaving the document (an URL typed, another site, closing the tab), which no guard sees.

```ts
const signedIn: CanActivate = async ({ inject, url }) =>
  (await inject(AuthService).check()) || { path: '/login', options: { query: { returnUrl: url } } };
const keepEdits: CanDeactivate<EditorPage> = editor => !editor?.dirty() || confirm('Discard the changes?');

export const routes = defineRoutes([
  { path: 'login', component: LoginPage },
  { path: '', component: ShellLayout, canActivate: [signedIn], children: [
    { path: 'editor/:id', component: EditorPage, canDeactivate: [keepEdits] }
  ] }
]);
```

- A language in the path (`/en/about`, `/it/about`): one `:lang` route holding the pages written once, its `canMatch` refusing what is no language (and loading its texts); the URL without prefix redirects from a `canActivate` reading `context.request?.headers.get('accept-language')` on the server, `navigator.languages` in the browser; `withHead` gives `lang`, the canonical and one `alternate` per language; links read `router.params().lang`; `prerenderParams` fills every `/:lang/...` pattern once per language, and the `**` nested in `:lang` gives each its `404.html`:

```ts
const LANGS = ['en', 'it'] as const;
const isLang = (value: string | undefined): value is typeof LANGS[number] => LANGS.includes(value as never);
const preferred = ({ request }: GuardContext) =>
  (request?.headers.get('accept-language')?.split(',') ?? (import.meta.env.SSR ? [] : navigator.languages))
    .map(tag => tag.trim().slice(0, 2).toLowerCase()).find(isLang) ?? 'en';

export const routes = defineRoutes([
  { path: '', canActivate: [context => `/${preferred(context)}`] },
  { path: ':lang', canMatch: [({ params }) => isLang(params.lang)], children: pages }, // pages ends with its own '**'
  { path: '**', component: NotFoundPage, status: 404 }
]);
const langs = () => LANGS.map(lang => ({ lang }));
export const prerenderParams = { '/:lang': langs, '/:lang/about': langs };
```

- Head and scroll: `withHead(context => …)` gives each page its `lang`, its links (canonical, alternates) and its metas from a `HeadContext`, written into `document.head` and, on the server, into the page; `navigate(target, { scroll: 'preserve' })` keeps the reader where they are (a switch of language).
- On the server the outlet renders the page of the URL, with its status, title and head (ssr.md); `xd prerender` with `"prerender": true` writes every route, `prerenderParams` filling the `:name` segments. The guards of the first URL run again in the browser, awaited by `provideRoot` before the root hydrates: what they write in a service (the user, the texts of a language) is there on both sides, and one answering `true` on the server decides in the browser (a token in `localStorage`; the HTML was sent to anyone: nothing private in it). The preloads do not run again. Something to do only once (exchange a code) goes in a preload, or in a guard that then redirects. A page reading `window`, `document` or the layout in `onInit` goes in a `@client` block.
- Specs: `using app = await startRouter(routes, { url, features: [withGuards()], providers })` of `@xaendar/router/testing` starts the routes as the application does (a fake Navigation API, the root, an outlet in `body`), then `await app.navigate(…)`, `app.page()`; a guard or a preload alone takes `guardContext(…)`; `checkRoutes(routes)` finds the routes no URL reaches. By hand, `installFakeNavigation(url)` gives happy-dom the Navigation API, then `provideRoot([...provideRouter(routes, withGuards()), …])` and `router.navigate(…)` (see the `test` skill).

## Rendering HTML

Interpolations always create text nodes. To render markup, apply `@@innerHtml` of `@xaendar/directives` to an empty element: it sanitizes the HTML (configurable with `options`, replaceable with `sanitizer`, skipped for `trustHtml(html)`) and writes it on the server too (see api/directives.md).

```html
@import { InnerHtmlDirective } from '@xaendar/directives'

<article @@innerHtml(html="{post().body}") />
```

A directive of the application writing `innerHTML` itself, for a behavior `@@innerHtml` lacks, writes it from an effect, on an empty element, and sanitizes it with `sanitizeHtml` unless the application controls the HTML:

```ts
@Directive({
  selector: 'appInnerHtml'
})
export class AppHtmlDirective extends CustomDirective<HTMLElement> {
  @Property('')
  public accessor html!: InputSignal<string>;

  public onInit(): void {
    this.effect(() => {
      this.element.innerHTML = sanitizeHtml(this.html(), undefined, this.element.localName);
    });
  }
}
```

The inserted markup is not a template: no bindings, listeners or directives, and every change replaces the content. The stylesheet of the component styles it.

## Theming

- Tokens are custom properties declared on `:root` in stylesheets listed in `xaendar.json`: `"tokens": ["@acme/ui/tokens.css", "src/tokens.css"]` (files of the project or of a package, the last one wins; CSS, Sass, Less). The pages link them by themselves: no `<link>`, no `@import`. Components read them with `var(--app-accent)`. Tokens local to a component go on `:host`; the ones its users set are documented by `@cssprop --card-gap` in its JSDoc.
- With `tokens`, `xd start`, `xd build` and the editor warn (never an error) about: a `var()` without fallback reading a name nothing declares; a name almost the one of a token, read with a fallback or given a value (`style.--app-acent`, `setProperty`); a token only a theme declares; a `light-dark()` in a token registered as `<color>` with `@property`. Correct the name instead of adding a fallback to silence it. Not seen: names built at run time, `getPropertyValue()`, a `var()` written in a script, stylesheets out of the build.
- Light and dark: one declaration, `--app-bg: light-dark(#fff, #0f1018)`, never two lists of tokens. `<meta name="color-scheme" content="light dark">` in `index.html` follows the system, as long as no stylesheet sets `color-scheme` on `:root`; a choice of the user writes `light` or `dark` in its `content` (and in `localStorage`, put back by an inline script after the meta, before the first paint; with server rendering, in a cookie the `render(url, request)` of `entry-server.ts` reads with `readCookie('theme', request)` of `@xaendar/common` and turns into `meta: [{ name: 'color-scheme', content }]` of the page). `color-scheme: dark` on any element gives that part of the page its own theme. Other themes, or values that are not colors: tokens under `[data-theme='sepia']`, the attribute bound to a signal; for the whole page on `<html>`, which the server writes before the first paint with `htmlAttributes: { 'data-theme': readCookie('theme', request) }` of the page `render` returns (`undefined` leaves the one of `index.html`; a `class` is replaced, not merged; a prerendered page still needs the inline script).
- A token derived from another on `:root` (`color-mix(in oklab, var(--app-accent), black 15%)`) keeps the accent of `:root` below an element overriding `--app-accent`: declare it again there.
- `part="heading"` lets users restyle one element with `::part(heading)`; nothing else crosses the shadow root. Expose a state as one more part (`part.selected="{ … }"`, styled `::part(tab selected)`), forward the parts of an inner component with `exportparts="label: button-label"`, and treat the names as public API (renaming one breaks the users' rules silently). Parts for elements users restyle freely, custom properties for shared values, slots for their own content.

## DOM work

- Reach elements with a query (`@Query`, `@Query.ref`), and work on them in `afterRender` or in an effect reading the query: it runs again when the element appears or disappears (focus a field as soon as an `@if` renders it).
- Draw (canvas, charts) in `this.effect` created in `afterRender`: it reruns when the signals it reads change.
- `ResizeObserver`, `IntersectionObserver`, `MutationObserver`: connect in `afterRender`, disconnect in `onDestroy`; their callbacks write signals.
- Listeners on `window` or `document`: prefer `@HostListener('window:…')`, which leaves by itself while the component is suspended. By hand: add in `onInit`, remove in `onDestroy` and in `onDisconnect`, add again in `onConnect`, with the same arrow-function field (a component removed with the DOM APIs is suspended, and runs `onDestroy` only if the framework destroys it). Listeners in the template need no cleanup.
- Elements of other libraries that need object properties: create them in `afterRender` (`new VanillaGauge()`, so the import is kept and the element defined), append them to an element of the template, and set the properties in an effect.
- Do not change bound attributes imperatively (`classList.add` on a bound `class` is lost at the next update): change the state instead.

## Optional slots

- To show something else when the parent passes nothing, write it inside the `<slot>` as its fallback: no query.
- When something outside the slot depends on it (a bar with border and padding around the slot, an `aria-describedby`, a class of the host, logic of the class), list the content going to it with `@Query.contentAll('[slot="footer"]')` and wrap the bar and its slot in `@if (footer().length)`. It works with the slot inside the `@if`, since the query watches the children of the host (`MutationObserver`), not the assignment.
- Never follow the content with `slotchange` listeners recomputing it: the event fires per slot and per change, nested slots included (thousands of times in a large table). A content query batches every change of the children of the host.
- A content query sees elements only: a default slot filled with text alone looks empty; use a named slot, the fallback, or `:has-slotted` in CSS where supported.

## Overlays

- Above the page without moving anything: `popover` (`popovertarget`, `popovertargetaction="hide"`, `showPopover()`) for menus, tooltips, pickers; `<dialog>` with `showModal()` for modals (focus trapped, page inert). They escape `overflow` and `z-index` (top layer) and keep the rules, bindings and server rendering of the component. Place them with CSS anchor positioning (`anchor-name` on the trigger, `position-anchor` and `anchor()` on the popover). A bare `popover` is `popover=""` (auto), as in HTML.
- Toasts and notifications added by code: `createComponent(Toast, { target: document.body })`.
- Only a part that must live elsewhere in the DOM (a drawer in the body, content in a layout container): `@@portal` of `@xaendar/directives`, never on an element at the top of a `@for` row.

## Keyboard focus

- Tabs, menus, listboxes, toolbars, radio groups: give the items their ARIA role and put `@@rovingFocus` of `@xaendar/directives` on the container (`orientation="horizontal"` for a row, `"both"` for a grid of `gridcell` in `role="row"` or `<tr>`, as a calendar): one Tab stop, arrows, `Home`/`End`, the selected item reached first. In a menu or a long listbox add `@@typeahead` beside it: a letter goes to the item starting with it. A listbox or a grid of thousands of rows adds `@@virtualRows`, whose rows not rendered the keys reach too (`@@typeahead` with the option `text` of `virtualRows`). Select on `(focus)` for tabs that follow the focus, on `(click)`/`Enter` otherwise.
- A panel above the page that is not a `<dialog>` (a drawer, a popup, an overlay moved by `@@portal`): `@@focusTrap(active="{ open() }")`, plus `(keydown.escape)` to close it. The focus goes back to the opener when it closes. A modal is a `<dialog>` with `showModal()`.

## Conflicting selectors

- Two libraries, or two versions of one, declaring the same selector: the first one loaded keeps it globally; the other one is used through a scope the application creates in one module (`export const legacy = createScope('legacy', { elements, directives })`), listing every component and directive of that version that clashes (its own templates use them too). Templates import the scope and write `<legacy:acme-button>` / `@@legacy:tooltip`.
- Never give a scope to a library: its name would be one more global name. Never rename the components of the project to dodge a clash: they must have unique selectors (the build fails), a scope is only for libraries.

## Components created in code

Notifications, dialogs and panels whose number or place is known only at runtime: `createComponent` of `@xaendar/core` with `owner: this` (see api/core.md).

```ts
public notify(text: string): void {
  const stack = this.stack();
  if (!stack) {
    return;
  }

  const notification = createComponent(NotificationComponent, {
    owner: this,
    target: stack,
    properties: [{ condition: () => this.urgent(), level: () => 'urgent' }],
    // A body in braces: returning the call would make the type of notification depend on itself
    events: [{ dismissed: () => { notification.destroy(); } }],
    content: [document.createTextNode(text)]
  });
}
```

A component chosen at runtime and shown at one place of the template (the widgets of a dashboard, the page of a router) is created by `@@componentOutlet` of `@xaendar/directives` (see api/directives.md), which recreates it when its class changes:

```ts
public readonly card = signal<typeof InfoCardComponent | typeof WarningCardComponent>(InfoCardComponent);
// A field, created once: the getter follows heading() without creating the card again
public readonly cardOptions: CreateComponentOptionsWithOptionalTarget<InfoCardComponent | WarningCardComponent> = {
  properties: [{ heading: () => this.heading() }]
};
```

```html
@import { ComponentOutlet } from '@xaendar/directives'

<div @@componentOutlet(component="{card()}" options="{cardOptions}") class="panel" />
```

## Lazy loading

```html
@import lazy { ReportComponent } from './report/report.xd.component.ts'

@if (reportReady()) {
  <app-report data="{data()}" />
}
```

```ts
public async openReport(): Promise<void> {
  await import('./report/report.xd.component');
  this.reportReady.set(true);
}
```

An element rendered before the module defines it shows nothing until then: the bindings set meanwhile are kept in its properties, which its inputs read once it is defined. `:not(:defined)` styles a tag while it waits.

## Libraries

A library of components and directives is developed in a workspace:

- `xd generate library @acme/ui` (`xd g l`, `--ssr`, `-s`, `-p`) creates the folder `ui` holding the project testing it (the usual layout) and the library in `libraries/ui` (`package.json`, `src/public-api.ts`, an example component), declared in `"libs": { "@acme/ui": { "root": "libraries/ui" } }` of the single `xaendar.json`. Options of a library: `entry` (default `src/public-api.ts`), `entries` (secondary entries of its package, `{ "./testing": "src/testing/index.ts" }`, imported as `@acme/ui/testing`), `ssr` (default `false`: without it `@hydrate`, `@client` and the `ssr` option of `@WebComponent` are errors in the library, and a server renders its components as `ssr: { render: false }`), its own `customElements` (the `compilerExtensions` of the workspace apply to every library), `wrappers` (`["angular", "vue"]`, default none), `tokens` (`["src/tokens.css"]`, its design tokens: published as `@acme/ui/tokens.css`, which the application adds to its own `tokens`; a warning says when no page loads them). `xd add library <name> [--ssr]` adds another one.
- The project imports a library from its sources by its package name (`@import { CardComponent } from '@acme/ui'`, through the `paths` of `tsconfig.json`), as an application installing it does. `xd g c <name> --library @acme/ui` (or run inside `libraries/ui`) creates the component in the library and exports it from its entry. `xd test` runs the libraries' specs too.
- An exported mixin (a function returning a class that extends the one it is given) writes its return type in a library, `Base & Constructor<Counter>`: its declarations cannot name an inferred one (`TS4058`, `TS4094`). An application can leave it inferred.
- Outside Xaendar: an application declares the tags of its own components in `HTMLElementTagNameMap` (`declare global { interface HTMLElementTagNameMap { 'ui-card': CardComponent } }` in a `.d.ts`), so `querySelector`/`createElement` give the class; events are already typed by the class (`ElementEventMap`). A built library does it itself, and defines its elements with `import '@acme/ui/elements'` (`import '@acme/ui'` alone, which reads no name, defines none in a production build: bundlers drop it); its users opt into JSX and Vue types with `import type {} from '@acme/ui/jsx'` / `'@acme/ui/vue'`. In Vue write the exact name of the event on the tag (`@valueChange`, not `@value-change`, which listens to another event), in JSX `on` and the exact name, one of a native event too (`onchange`, not `onChange`). What a host directive exposes is typed too, by its exposed name, and leaving out a required input is a type error. A component with `FormAssociatedDirective` takes `name`, `form` and `disabled` on its tag without declaring them: in Vue `:disabled="saving || undefined"` (`false` is written as text and disables it), in React only the ones its class has no member named like, a setter excepted, so keep the directive in a member not called `form` in a library meant for React. Angular checks nothing under `CUSTOM_ELEMENTS_SCHEMA`.
- With `"wrappers": ["angular", "vue"]` on a library, an Angular (18+) or Vue (3.4+) application uses its elements as its own components, type-checked, with nothing to configure (no `loadSignals()`, `CUSTOM_ELEMENTS_SCHEMA` nor `isCustomElement`), server rendering of Angular and Nuxt included: `import { UiCard } from '@acme/ui/angular'` is a standalone directive matching `<ui-card>` (`[(value)]` on a model; `ngModel`/`formControl` on the model `value`, else `checked`, which a `reset()` gives its initial value back, or `null` when it is required or its type has one; the element is `nativeElement`, or a template reference on the tag (`#card`, `card.close()`); a component with `FormAssociatedDirective` takes `disabled`, `name` and `form` with no input of its own, in Vue too), `import { UiCard } from '@acme/ui/vue'` a component (`v-model:value`; `v-model` alone on `value`, else `checked`; the element is `$el`; children go to slots by the `slot` attribute, not `v-slot`, and no `<template>` reaches a `@Query.contentTemplate`; an array changed in place, `items.push(…)`, reaches the component, an object changed in place does not: assign a new one). Names are the tag in Pascal case; events give the `CustomEvent` (`$event.detail`); `onInit` and the first render find every input already written, as in a Xaendar template, and `onDestroy` runs when the framework removes the element for good (a tag without its wrapper is only suspended: release in `onDisconnect`). There is none for React: React 19 renders the tags, typed by `@acme/ui/jsx`, once they are defined (in an effect with Next.js, after `loadSignals()` and `import('@acme/ui/elements')`). A lighter bundle of the application, optional: define `__XAENDAR_HYDRATION__` as `'false'` in its `vite.config` (`define`) or in webpack (`DefinePlugin`), which leave out the code of the development and of the server on their own; with esbuild and the Angular CLI (`define` of the `production` configuration in `angular.json`) define `__XAENDAR_DEV__`, `__XAENDAR_HYDRATION__` and `__XAENDAR_SERVER__`, all `"false"`. Never with `xaendarPlugin()` or `xd build`, which define them. A page without a bundler maps in its import map, besides the packages, `#dev-mode` to `dist/flags/dev-mode.js` of `@xaendar/signals` and `#server` to `dist/flags/server.browser.js` of `@xaendar/di`; Parcel needs `"@parcel/resolver-default": { "packageExports": true }` in the `package.json` of the application.
- `xd build` builds the application, then every library in the order of `libs` (`--app` or `--libs` for one of the two, `--libs` in a workspace without an application; `xd build ui` only one library) into a package ready for `npm publish ./dist/ui` (`outDir`, default `dist/<folder>`; without `./` npm looks for a repository of GitHub; `--access public` the first time for a scoped name): components compiled ahead of time, one module per component and directive, their declarations, `xaendar-manifest.json` and `custom-elements.json` (the Custom Elements Manifest for Storybook and other tools, described by the JSDoc of the classes: `@slot`, `@csspart`, `@cssprop`, `@internal`), plus the server code in `server/` with `ssr: true`. A library is built after the workspace libraries it depends on, which it reads from their builds. The build of the application (`xd prerender` too) empties `dist` but for the packages of the libraries in it: `--app` and `--libs` run in any order; a `dist` deployed as it is holds them, unless they have an `outDir` elsewhere. A `libs` declaring no library, the last one removed, makes the folder a project again: `xd build` builds it.
