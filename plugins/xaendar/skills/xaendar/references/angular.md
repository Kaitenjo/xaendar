# Porting Angular code

## Correspondences

| Angular | Xaendar |
| --- | --- |
| `@Component` | `@WebComponent({ selector, styleUrl, templateUrl })` on a class extending `CustomElement`, in a `.xd.component.ts` file; `selector` needs a dash |
| `imports: [...]` of a standalone component | `@import { X } from './x.xd.component.ts'` at the top of the template |
| `input()`, `@Input` / `input.required()` | `@Property(default)` / `@Property.required()` on `public accessor x!: InputSignal<T>`; in the template an input is a signal: `x()`, not `x` |
| `output()`, `@Output` + `EventEmitter` | `@Event()` on `public accessor x!: Output<T>`, `this.x.dispatch(value)`: a DOM `CustomEvent`, `$event.detail` in the parent |
| `model()`, `model.required()` | `@Model(default)` / `@Model.required()` on `public accessor x!: ModelSignal<T>`, `this.x.set(v)` dispatching `xChange` (a DOM `CustomEvent`, `$event.detail`) |
| `[(x)]="sig"` two-way binding | the same: `[(x)]="sig"`, `sig` a writable signal named without `()`; Angular's assignment to a plain field (`[(x)]="field"`) does not exist |
| `[(ngModel)]` on native fields | `(input)` + a directive writing the property (patterns.md, Forms) |
| `ControlValueAccessor` (a component in a form) | `FormAssociatedDirective` of `@xaendar/forms` in `hostDirectives`, on the native form-associated custom elements: `form.setValue(signal)` (once), `form.setValidators([...])` for the component's own constraints, `form.disabled`; the element joins any native `<form>` (`FormData`, validation, reset, `<fieldset disabled>`) |
| `ngModel`, `[formControl]`, `Validators.x` | `@@formField(validators="{[required(), minLength(3)]}")` of `@xaendar/forms` on a native field or such a component, read with `@Query.ref('name', { read: FormFieldDirective })` as `#ctrl="ngModel"`: read-only signals `untouched`, `pristine`, `valid`, `errors` (the opposite is `!`); validators `(value) => errors`, exported without namespace (`required`, `email`, `min`…) |
| `host: {...}`, `@HostBinding`, `@HostListener` | `@HostAttribute('attr' \| 'class.x' \| 'style.x')`, `@HostListener('event' \| 'window:event' \| 'document:event')`, key events included (`@HostListener('document:keydown.escape')`) |
| `(keydown.enter)`, `(keyup.control.shift.z)`, `(keydown.code.keya)` | the same key events; `control` (not `ctrl`), `esc` for `escape`, `space`, `dot`; modifiers matched exactly; no `.prevent`/`.stop` (call it on `$event`) |
| `signal`, `computed`, `effect`, `untracked` | the same names from `@xaendar/core/signals`; `this.effect()` for effects bound to the component |
| `linkedSignal` | `computed(previous => …, { writable: true })`: settable, reset when a signal it reads changes, the callback receiving the previous value; no `{ source, computation }` form (read the source in the callback) |
| `viewChild`, `viewChild.required`, `viewChildren` | `@Query`, `@Query.required`, `@Query.all`, `@Query.ref('name')` on `accessor x!: QuerySignal<…>`, read as `x()` in the template |
| `contentChild`, `contentChild.required`, `contentChildren` | `@Query.content`, `@Query.contentRequired`, `@Query.contentAll`: the content passed to the component (its light DOM), whether a slot renders it or not; `{ descendants }` with the same defaults (`true` for the single ones, `false` for `@Query.contentAll`); `[slot="x"]` in the selector for the content of a slot; read as `x()` in the template |
| `ngOnInit`, `ngAfterViewInit`, `ngOnDestroy` | `onInit`, `afterRender`, `onDestroy`: run at every render and when the framework destroys the component; a component moved or removed with the DOM APIs is suspended instead (`onDisconnect`), then resumed (`onConnect`), as a detached and reattached view |
| `ngOnChanges` | read the inputs reactively: `computed`, `this.effect` |
| attribute directive | `@Directive({ selector: 'appX' })` on a class extending `CustomDirective<E>`, applied with `@@appX(...)` |
| structural directive (`*ngIf`-like) | a class extending `StructuralDirective` with `shouldRender()`, applied with `*appX(...)` |
| `hostDirectives` | the same option of `@WebComponent`, with `{ directive, properties, events }` |
| `{{ expr }}` | `{ expr }` |
| `[innerHTML]="html"`, `DomSanitizer` | `@@innerHtml(html="{html}")` of `@xaendar/directives`, sanitized as Angular does (`options` changes what is kept, `sanitizer` replaces the sanitizer); `bypassSecurityTrustHtml(x)` → `trustHtml(x)`; `sanitize(SecurityContext.HTML, x)` → `sanitizeHtml(x)` |
| URL sanitization (`unsafe:`), `bypassSecurityTrustUrl`, `bypassSecurityTrustResourceUrl` | bound URLs checked as `security.urls`/`security.resourceUrls` of `xaendar.json` ask (default `"remove"`, which leaves the attribute out, `"warn"` writes it with a warning; resource URLs pass for the origins of `security.trustedOrigins`, `//host` read as `https:` whatever the page); `bypassSecurityTrustUrl(x)` → `trustUrl(x)`, `bypassSecurityTrustResourceUrl(x)` → `trustResourceUrl(x)` of `@xaendar/core`; `sanitizer.sanitize(SecurityContext.URL, x)` → `sanitizeUrl(x)`, `RESOURCE_URL` → `sanitizeResourceUrl(x)` (`null` instead of `unsafe:` or a throw), `HTML` → `sanitizeHtml(x)` of `@xaendar/directives` |
| `[attr]="expr"`, `[prop]="expr"` | `attr="{expr}"`: an attribute on native elements, an input on components |
| `[attr.x]="expr"` | `attr.x="{expr}"`: always the attribute, never the input named `x`; merged with the host bindings (template > directives > component, `null` no opinion) |
| `[class.x]="cond"` | `class.x="{cond}"`, without brackets |
| `[style.x]`, `[style.width.px]` | without brackets, value in braces: `style.x="{value}"`, `style.width.px="{n}"`, `style.--var="{v}"`; merged with directives and host bindings with the precedence of Angular (template > directives > component, a key > the string) |
| `[class]="{…}"`, `[style]="{…}"` | no object bindings on the attributes: one `class.x` / `style.x` per key, the string `class="{`a ${b()}`}"`, or `@@class` / `@@style` |
| `[ngClass]="expr"`, `[ngStyle]="expr"` | `@@class(value="{expr}")`, `@@style(value="{expr}")` of `@xaendar/directives`, with the same values (`ngStyle`'s `'width.px'` keys included); for a few keys known in advance, `class.x` / `style.x` are lighter |
| `@if`, `@for`, `@switch` | the same blocks, `@for` with `@empty` and `$count`, over any iterable, its variables read as in Angular (`item.name`, `$index`) |
| `@defer (on …)` with `@placeholder`, `@loading`, `@error` | `@defer (triggers) { … }` with the same blocks, written once each in any order, triggers separated by commas without `on`: `load` (`immediate`), `idle`/`idle(500)`, `timer(2s)`, `visible` (`viewport`), `interaction`, `hover`, `when expr`; no parentheses waits for `idle`. An element: `hover(ref)`, `visible(ref, { rootMargin: '200px' })` (Angular's `viewport({ trigger: ref, … })`). `prefetch idle`, `prefetch when expr` (Angular's `prefetch on idle`). `@placeholder (minimum 500ms)`, `@loading (after 100ms, minimum 1s)`, commas between the parameters. `@error (error)` receives the error |
| `@defer (hydrate on …)` | `@hydrate (triggers) { … }` (the triggers of `@defer` without element refs, `never`, and `prefetch`): only for content rendered on the server, in the browser the content renders at once |
| `TestBed.createComponent()`, `fixture.componentRef.setInput()`, `fixture.whenStable()`, `TestBed.inject` overrides | `@xaendar/core/testing`: `createFixture(Component, { inputs, events })`, `fixture.setInputs({ … })`, `await fixture.whenStable()`; fakes given with `provideRoot([...])` of `@xaendar/di`, `resetRoot()` after each test |
| `TestBed` `DeferBlockBehavior`, `getDeferBlocks()`, `render(DeferBlockState.Complete)` | `@xaendar/core/testing`: `setDeferBlockBehavior('manual')`, `getDeferBlocks(element)`, `await block.render('complete')` |
| CDK `a11y`: `FocusKeyManager`/`ListKeyManager`, `cdkTrapFocus`, `cdkTrapFocusAutoCapture` | `@@rovingFocus(orientation="{ 'horizontal' }")` on the container of the items (ARIA roles, or `items="selector"`); `@@focusTrap(active="{ open() }")`, focusing the first `[autofocus]`/tabbable on activation and restoring the focus on deactivation (`restoreFocus`) |
| `*ngComponentOutlet="component; inputs: …"`, `ViewContainerRef.createComponent` | `@@componentOutlet(component="{card()}" options="{cardOptions}")` of `@xaendar/directives` (options typed `CreateComponentOptionsWithOptionalTarget`, kept in a field), or `createComponent(Class, { owner: this, … })` in code |
| `<ng-content select="…">` | `<slot name="…" />`; children pick it with `slot="…"` |
| `<ng-template #row let-item>` + `ngTemplateOutlet` | `<template row(item: Item)>` + `@render row(item)` in the same template |
| `contentChild(TemplateRef)` / a `TemplateRef` input + `ngTemplateOutlet` | `<my-list><template row(item)>…</template></my-list>` read by `@Query.contentTemplate<[item: Item]>('row')` (parameter types inferred from it), or `input="{row}"` on an input typed `TemplateRef<[item: Item]> \| null`; the child renders it with `@render row()(item)` |
| `contentChildren(ColumnDirective)` with a `TemplateRef` and inputs per column | `<template column(row) header="Total">` repeated, read by `@Query.contentTemplateAll<[row: Row]>('column')`: `column.template` and its static `column.attributes` |
| a plain `<template>` cloned by code | `<template #tpl>` without `name(…)`: a real `HTMLTemplateElement` with static content |
| `@let` | `@let name = value;`, read as `name`, as in Angular |
| pipes | methods of the class and `computed` signals |
| services, `inject()`, providers | modules exporting signals, `computed`s and functions (patterns.md, Shared state); per-subtree services with `@xaendar/di` (api/di.md): `@ProvideIn('root')`, `@Provide([...])` on the element, `@Inject(Token)` accessors and `inject()` in services, `{ token, value \| class \| factory \| existing }` instead of Angular's `provide`/`useX`; `provideAppInitializer`/`provideEnvironmentInitializer` → `provideInitializer(() => …)` in the same lists, run as their injector starts (`provideRoot` for the root, which returns a promise to await like `bootstrapApplication`; an element's at its connection), async ones awaited one after the other |
| `Router`, `RouterOutlet`, `routerLink` | `@xaendar/router`: `Router` (signals `params()`, `query()`, `data()` instead of `ActivatedRoute` observables), `<xd-router-outlet>`, plain `<a href="{router.href(…)}">` with `isActive` for `routerLinkActive` (api/router.md) |
| `CanMatchFn`, `CanActivateFn`, `CanDeactivateFn<T>`, `canActivateChild` | plain functions in the same route fields: `canMatch: [(context) => …]`, `canActivate: [(context) => …]` (on the parent for its children: they run for every route entered, outermost first), `canDeactivate: [(element, context) => …]` typed `CanDeactivate<Page>`, the element shown in place of the component instance; no class guards, no `ActivatedRouteSnapshot`/`RouterStateSnapshot`: `context` holds `url`, `path`, `params`, `query`, `data`, `from`, `navigationType`, `route`, `signal` |
| `inject(AuthService)` inside a guard | `context.inject(AuthService)` (the root's providers, `provideRoot`; valid after an `await` too). Never `inject()` of `@xaendar/di` there: it throws outside a provider creating a value |
| a guard returning `UrlTree` / `RedirectCommand` (`router.parseUrl('/login')`, `router.createUrlTree(…)`) | a target string (`'/login'`, `'?tab=x'`), or `{ path: '/login', options: { query, queryHandling, data, replace } }`; `Observable<boolean>` → a promise |
| `{ path: 'old/:id', redirectTo: '/new/:id', pathMatch: 'full' }`, `redirectTo` as a function | `{ path: 'old/:id', redirectTo: '/new/:id' }` (always full match, absolute, keeping query, fragment and data); a function → a `canMatch` answering the target |
| `resolve: { user: userResolver }`, `ResolveFn<User>` | `preload: { user }` with `const user: Preload<User> = ({ params, inject, signal }) => …` (blocking as a resolver; run again when the parameters of the route change, with `force` and on a reload, not for the query: no `runGuardsAndResolvers`) |
| `ActivatedRoute.data` (the resolved values), `route.snapshot.data` | `router.preloaded()` (the preloads of the routes matched, merged, the innermost winning); static `data` of a route → a constant in the page |
| `withComponentInputBinding()`, route values as inputs | none: the router writes no input (it cannot tell the inputs of any custom element); read `router.params()`, `query()`, `preloaded()` from an `@Inject(Router)` accessor, in the template or a `computed` |
| `NavigationCancel`/`NavigationError` events of a guarded navigation | the outcome of `router.navigate`: `'blocked'`, `'redirected'`, `'cancelled'`, `'error'` (an error page shown), or a rejection with what the guard threw |
| `router.currentNavigation()`, `NavigationStart`/`NavigationEnd` for a spinner | `router.navigating()`: a `PendingNavigation` or `null` |
| `withNavigationErrorHandler`, a redirect to an error route on `NavigationError` | `errorComponent` on the route (the innermost wins) or `provideRouter(routes, { errorComponent })`; the page reads `router.error()`; `notFound()`/`isNotFound()` for a resource missing |
| `title: 'Users'` / `ResolveFn<string>` title, `TitleStrategy` | `title: 'Users'` or `title: ({ preloaded }) => …`; `` provideRouter(routes, { title: title => `${title} · Shop` }) `` for the strategy; `router.title()` |
| static `data` of a route (breadcrumbs, roles) | `meta: { … }`, typed by completing `RouteMeta`, read from `router.matches()` |
| `withInMemoryScrolling({ scrollPositionRestoration, anchorScrolling })` | built in: restored on back/forward/reload, fragments found in shadow roots too, top otherwise |
| `withViewTransitions()` | `provideRouter(routes, { viewTransitions: true })`, types `xd-back`/`xd-forward` instead of `onViewTransitionCreated` |
| `HttpClient` | `fetch` in async methods writing signals (patterns.md, Async data) |
| `styleUrls`, `:host`, `::ng-deep` | `styleUrl`, `:host`, `::part()` and custom properties: nothing pierces the shadow root |

## Steps

1. Create the files with `xd generate component <selector> -p <folder>`, then move the class members: inputs, outputs and queries become decorated accessors, state stays in signals, `computed` callbacks move to `_computeX()` methods (SKILL.md, Code conventions).
2. Rewrite the template: single braces, every attribute value in double quotes, self-closed empty elements, one method call per listener (key events such as `(keydown.enter)` stay as they are), no pipes, `@import` for every component, directive and module symbol it reads. Add `()` to every input, model, query, `computed` and `signal` it reads: Angular's `@Input()` is a plain value (`disabled`), a `@Property` is a signal (`disabled()`). Only `@let`, `@for` variables and `<template>` parameters stay without parentheses.
3. Replace application-wide services with store modules (or `@ProvideIn('root')` classes of `@xaendar/di`), component-level `providers` with `@Provide`, and `HttpClient` calls with `fetch`.
4. Replace `ng-content` with slots, and component styles that relied on view encapsulation emulation with `:host`, `::slotted()`, `::part()` and custom properties.
5. Read every identifier of the template again and look up how the class declares it: a `@Property`, `@Model`, `@Query`, `computed` or `signal` needs `()` (the compiler checks it only in bindings to typed inputs, not in `@if` or text). Then run `/xaendar:check` and fix every `Xaendar:` error.

## What works differently

- Bindings on native elements call `setAttribute`: a boolean adds the attribute empty or removes it (`disabled="{busy()}"` works), except on `aria-*` and enumerated attributes (`draggable`, `spellcheck`, `contenteditable`), which get `"true"`/`"false"`; `null` removes the attribute as `[attr.name]` does, unless a directive or the component writes it, whose value comes back; `value`/`checked` are only the initial state.
- A removed element is destroyed, and rendered again as a new instance: never move or reattach elements with the DOM APIs.
- Inputs are never written by attributes set from outside the templates, and the hooks run at every connection, not once.
- Expressions cannot assign, create objects with `new`, or declare functions: logic belongs in the class.
