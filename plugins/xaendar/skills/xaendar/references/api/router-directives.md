# `@xaendar/router-directives`

The directives of `@xaendar/router`, a library of its own (peer of `@xaendar/core`, `@xaendar/di` and `@xaendar/router`: the router never depends on core). `xd add router-directives`.


### RouterLinkDirective (template directive, `@@routerLink`)

```html
@import { RouterLinkDirective } from '@xaendar/router-directives'

<nav>
  <a @@routerLink(to="/" exact="{true}" activeClass="active")>Home</a>
  <a @@routerLink(to="/admin" activeClass="active")>Admin</a>
  <a @@routerLink(to="/users/42" query="{ { tab: 'posts' } }")>User 42</a>
  <a @@routerLink(to="{ '/fr' + router.path() }" scroll="preserve")>Français</a>
</nav>
<a @@routerLink(to="?" query="{ { page: page() + 1 } }" queryHandling="merge")>Next page</a>
<div class="card" @@routerLink(to="{ '/users/' + user.id }")>…<button (click)="follow(user)">Follow</button></div>
```

Angular's `routerLink` and `routerLinkActive` in one directive. Inputs:
- `to` (`RouteTarget<To> | null`, `null` by default: no link; the class is `RouterLinkDirective<const To extends string = string>`): a path from the root of the application, one starting with `./` or `../` (from the current path, as an `href`) or `?…`/`#…`, as `router.navigate()` takes it. Once the table is registered (`Register` of `@xaendar/router`, [router.md](router.md) Typed routes) a target matching no route is an error of the template, with the closest path (`No route matches "/user/42". Did you mean "/users/:id"?`), and the editor completes the paths of the table: a static value is typed as its literal (`to="/user/42"` fails), a template literal fills a parameter (`` to="{ `/users/${user.id}` }" ``), a `string` (`'/users/' + user.id`, `router.path()`) is never checked;
- `query`, `queryHandling`: as `router.href()`;
- `data`, `replace`, `force`, `viewTransition`, `scroll` (`'auto' | 'preserve'`): as `router.navigate()`;
- `activeClass` (`string | null`, none by default);
- `exact` (`false`);
- `matchQuery` (`false`): active only while the URL shown also holds the query of the link (each parameter with all its values) and its fragment when it has one, and none of the parameters `query` gives as `null`: the tab showing all is `<a @@routerLink(to="?" query="{ { tab: null } }" queryHandling="merge" matchQuery="{true}" activeClass="active")>`, without the `null` it stays active on every tab; a parameter the link does not name (`?utm_source=newsletter`) does not count; a `?…`/`#…` target is then active (`<a @@routerLink(to="?tab=posts" matchQuery="{true}" activeClass="active")>`);
- `ariaCurrent` (`'page'` by default, `null` for none).

On `<a>`/`<area>` it writes `href` = `router.href(to, { query, queryHandling })` (base included). The router intercepts the click as for any link; modifier keys, `target` and `download` stay the browser's. Only `data`, `replace`, `force`, `viewTransition` or `scroll: 'preserve'` make a plain click call `router.navigate()` (a new tab opens the `href`, without them). On any other element: `role="link"`, `tabindex="0"`, click or `Enter` navigates as a link does (`Ctrl`/`Meta`/`Shift` or the middle button open a new tab or window, `Alt` does nothing; a `<button>` gets `type="button"` unless the template writes a type, so it never submits its form, selecting text with the pointer follows nothing), events from a control inside it (button, field, link, `[tabindex]`) stay that control's; prefer an `<a>`.

`activeClass` is given while `router.isActive(to, { exact })`; `aria-current` only on the current page (always exact). Without `matchQuery`, a target `?…`/`#…` is never active, and the query is ignored: a link changing only the query (a next page) targets `?` (`to="?" query=… queryHandling="merge"`), never `router.path()`, which would mark it as the current page. On an element that is no link, prefer one with no role of its own (a `<div>` card, not a `<tr>`/`<li>`, whose table or list semantics `role="link"` would erase), or an `<a>` inside it. Everything is a `@HostAttribute` of a directive: an `href`, `class.x` or `aria-current` bound in the template wins (do not bind `href` next to `@@routerLink`). The router is injected from the element in `onInit` (`provideRoot` awaited first), so the server writes `href`, class and `aria-current`. A router not started (no Navigation API) leaves links to the browser; another element loads the page (`location.assign`). A navigation rejected (a guard throwing) goes to `reportError`.

### PrefetchDirective (template directive, `@@prefetch`)

```html
@import { PrefetchDirective, RouterLinkDirective } from '@xaendar/router-directives'

<a @@routerLink(to="/products") @@prefetch>Products</a>
<a href="{ router.href('/users/' + user.id) }" @@prefetch(preloads="{true}")>{ user.name }</a>
<a @@routerLink(to="/pricing") @@prefetch(on="visible")>Pricing</a>
<div class="card" @@routerLink(to="{ path }") @@prefetch(to="{ path }")>…</div>
```

Loads the page of a link before it is followed (`prefetch()` of `@xaendar/router`): the code of its lazy routes and, with `preloads`, the values they preload, which the navigation takes.

- `on` (`'hover'`): `hover` loads once the pointer stayed 80 ms on the element, at once on focus and touch; `visible` as soon as the element is in view (`IntersectionObserver`, once per connection and again when the link shows another path, as one whose target comes with the data; not for the query alone): only for the few links most readers follow.
- `to` (`RouteTarget<To> | null`, `null`; `PrefetchDirective<const To extends string = string>`): the target as `navigate` takes it, checked as the one of `@@routerLink`, for an element without `href`; `null` reads the `href` of the element (written by `@@routerLink` or by the template, base included).
- `preloads` (`false`): the routes' `preload` functions too (needs `withPreloads()`); they run before any guard, so leave it off for a route whose preload relies on its guards.
- Nothing for a reader saving data (`navigator.connection.saveData`), on a connection as slow as 2G (`effectiveType`; both told by Chromium alone), for an URL out of the application, nor on the server; it never throws nor fails the page.
