# `@xaendar/core`: classes and functions

`CustomElement`, `customElementOf`, `createComponent`, `CustomDirective`, `StructuralDirective`, `Output`, the option types, `getTransferState`, `onLeave`, `createScope`, URL trust. The decorators are in `core-decorators.md`.

### CustomElement (class)

```ts
class X extends CustomElement { hostDirectives: HostDirectives; onInit?(); afterRender?(); onDestroy?(); onDisconnect?(); onConnect?(); effect(fn, options?): () => void; createComponent(Class, options?): ComponentRef<Class> }
```

Base class of components: an open shadow root, the lifecycle hooks, and effects disposed when the framework destroys the component. `hostDirectives` is a map from the class of each host directive to its instance (`this.hostDirectives.get(Tip)`, typed): the directives start before `onInit` and stop after `onDestroy`. `connectedCallback` and `disconnectedCallback` belong to the base class: never declare them. A removal by the framework (`@if` branch left, `@for` row removed, `destroy()` of a reference) runs `onDestroy`, disposes the effects, removes the template and destroys the components created with `createComponent`; an `onDestroy` throwing is reported in a microtask, the removal going on. A removal by code with the DOM APIs (`remove()`, `insertBefore()`, `append()` elsewhere) suspends the component instead: `onDisconnect` runs, the effects stop watching the signals, `window:`/`document:` host listeners, `@defer` triggers and query observation stop, the template, the children and their state stay; inserted again, it resumes without rendering again: the effects watch again (running once when a signal changed meanwhile), then `onConnect` runs (never `onInit`/`afterRender`). A suspended component never inserted again is collected without `onDestroy`: release in `onDisconnect` what `onInit` registered outside. An effect created in the constructor or a field initializer is created at the insertion, once the inputs are set, before `onInit`, and again at each insertion after the framework destroyed it; in a directive, once its element is set, before `onInit`. An element never inserted (a clone) runs none. Once destroyed (code resuming after an `await`), `effect()` creates nothing and `createComponent()` throws, on a directive once it stopped too; an effect created while suspended runs once, then waits for the resumption.


### customElementOf (function)

```ts
function customElementOf<Element extends HTMLElement>(base: Constructor<Element>): new () => CustomElement & Element
```

The class a customized built-in element extends (`extends` of `@WebComponent`): `class CopyButtonComponent extends customElementOf(HTMLButtonElement)`. The class of the native element with the members of `CustomElement` (the same code), created once per native class and shared; `customElementOf(HTMLElement)` is `CustomElement`. The class the component extends must be the class of the tag it declares in `extends`: the build reports another one.

### createComponent (function)

```ts
createComponent<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options: CreateComponentOptions<Component, Directives>): ComponentRef<Component>
createComponent(ToastComponent, { owner?: CustomElement | CustomDirective, target?: Element /* required without owner */, scope?: ElementScope, properties?: [{ input: () => value, condition?: () => boolean }], events?: [{ output: (event: CustomEvent<T>) => void, valueChange: (event: CustomEvent<T>) => void /* of a model */, click: (event: MouseEvent) => void, condition? }], directives?: [Directive | { directive, condition?, properties?, events? }], content?: Node[] })
```

Imported from `@xaendar/core` (no method of `CustomElement`/`CustomDirective`: `this.createComponent` no longer exists). Creates a component in code and appends it to `target`, or, with an `owner` and no `target`, to the owner's host element (the element of the component, the element the directive is applied to), finding the services of `@xaendar/di` of its owner even in a `target` elsewhere in the page (a toast in `document.body`), bound as a tag of a template is: the inputs are set before the element is appended (its `onInit` reads them), then the directives are applied and the content appended (projected through its slots; a `DocumentFragment` gives its nodes). Getters and conditions run in effects. A group with a `condition` is bound only while it holds; when it stops, its inputs go back to their defaults and its listeners stop. Throws for a class without `@WebComponent`, an input bound as `condition` or an event named `condition` given to a group with a `condition` (give the input an alias), an input bound by two groups, a structural directive, or a directive that is already a host directive of the component. With `owner: this` the component belongs to the owner: it is destroyed when the framework destroys the owner (a directive: stops), after `onDestroy`; while the owner is suspended (removed with the DOM APIs) it is too: one created into a target outside the owner leaves the page and goes back to the end of the target when the owner resumes (`destroy()` in `onDisconnect` to drop it); throws once the owner is destroyed, or when it is no component nor directive (the element of a component whose constructor threw). Without `owner` (the root of an application in `main.ts`, a component mounted from a service) `target` is required and the component belongs to nothing: it lives until `ref.destroy()`, or until a template removes the element holding it, which destroys it and disposes its bindings, with an `owner` too; created while the content of a `@try` renders, it stays when the content throws, its errors not caught. On the server it constructs the component without rendering it, unless a directive calls it in `onInit` into its own element, a native one left empty by the template (no other `target`, no `scope`): the component is then in the HTML (`content` comes in the browser), its constructor and `onInit` run there, and the same call in the browser adopts it. So a directive calling it on the server calls it outside of an effect, as effects do not run there. Removing its element with the DOM APIs only suspends it. Callable from the constructor, a field or `onInit`; the creation is not tracked by an enclosing effect. In a directive, call it from `onInit`. A generic component takes its type arguments after the class, `createComponent(PickerComponent<Row, number>, …)`, in `createFixture` too: without them a type parameter is its constraint or `unknown`, not its default type; the class `customElements.whenDefined()` gives is refused until it is typed (`type as Constructor<CardComponent>`). A getter returning a string literal for a union-typed input of a *directive* needs `as const`.

### ComponentRef (type)

```ts
{ readonly element: Component; destroy(): void }
```

The result of createComponent: the element, already in the DOM, and the function destroying it earlier (removes the element, unbinds its inputs and events, destroys its directives; the content nodes leave with the element). Calling it again, or after the owner is gone, does nothing. Removing the element with the DOM APIs leaves its bindings alive: call `destroy()`.

### CreateComponentOptions, CreateComponentOptionsWithOptionalTarget (types)

```ts
CreateComponentOptions<Component, Directives> = { target?: Element; owner?: CustomElement | CustomDirective; properties?; events?; directives?; scope?: ElementScope; content?: Node[] } // target or owner required
CreateComponentOptionsWithOptionalTarget<Component, Directives> // without owner, target optional
```

The options of `createComponent`: `target` is required without `owner`; `CreateComponentOptionsWithOptionalTarget` has no `owner` and an optional `target`, as `@@componentOutlet` takes them (it is their owner). Type a field holding options with them (`public readonly options: CreateComponentOptionsWithOptionalTarget<CardComponent> = { … }`). The groups of the component suggest and type the inputs, outputs, model change events and native events it declares, and accept any other name (a getter of any value, a listener taking an `Event`): TypeScript cannot see what its `hostDirectives` expose, so those are bound by the name they are exposed with, from the documentation of the component, and an exposed event's listener annotates its parameter (`(event: CustomEvent<string>) => …`). A name in `properties` that is neither an input of the class nor an exposed one throws when the component is created, as in a template (`X does not declare a property named "name"`): a group sets inputs, never other members of the element; a misspelled name in `events` is not reported, since any event can be listened to. The groups of a directive in `directives` accept only what the directive declares. `renderToString` takes and checks its `inputs` the same way.

### HostDirectives (type)

```ts
ReadonlyMap<Constructor<CustomDirective>, CustomDirective> & { get<D>(directive: Constructor<D>): D | undefined }
```

The type of `hostDirectives`: the instances exist with the element, so a field initializer can read them. A template cannot name a class: expose the instance in a public field.

### CustomDirective (class)

```ts
class X extends CustomDirective<E> { element: E; onInit?(); afterRender?(); onDestroy?(); onDisconnect?(); onConnect?(); effect(fn, options?): () => void; createComponent(Class, options?): ComponentRef<Class>; dispatchEvent(event: CustomEvent): boolean }
```

Base class of the directives acting on the element they are applied to. `element` is set after the constructor: use it from `onInit`, which runs once the inputs are bound and the element is in the document, before its children are rendered. `afterRender` runs once the element has rendered: right after `onInit` for a directive of a template, and for a host directive (started before its component) at the end of the render of the component, with its Shadow DOM built and before the `afterRender` of the component: use it to reach `this.element.shadowRoot`. `onDestroy` runs when the element leaves the template or a conditional branch applying the directive is left (a new instance is created when it is taken again). `onDisconnect`/`onConnect` run when the component holding the element is suspended (removed with the DOM APIs) and resumed: stop and restart there what the directive holds outside the element (its effects are suspended by themselves, one created meanwhile after its first run). Outputs are dispatched on the element; `dispatchEvent` returns `false` when a listener canceled a cancelable event.

### StructuralDirective (class)

```ts
class X extends StructuralDirective { shouldRender(): boolean | Promise<boolean> }
```

Base class of the directives deciding whether the element they are applied to is rendered. `shouldRender` runs in an effect: it is evaluated again when a signal read before its first `await` changes, and the element exists while every structural directive on it returns `true`. A pending promise keeps the current state, and only the latest evaluation decides. No element, no outputs, no hooks, no `@HostAttribute`/`@HostListener`, and no conditional inputs.

### Output (class)

```ts
class Output<T = void> { dispatch(...args: T extends void ? [options?: EventOptions] : [detail: T, options?: EventOptions]): void }
```

The class of an @Event accessor: dispatch dispatches a CustomEvent named after the accessor on the host element. Without a type argument the event carries no detail: `$event` is a `CustomEvent<null>`.

### EventOptions (class)

```ts
new EventOptions({ bubbles?: boolean, cancelable?: boolean, composed?: boolean })
```

The options of an output: a plain object in @Event, an EventOptions instance in a single dispatch (merged over the ones of the decorator). By default an event neither bubbles nor leaves the shadow root.

### WebComponentOptions (type)

```ts
{ selector: string; hostDirectives?: Array<Constructor<CustomDirective> | HostDirectiveOptions>; ssr?: { hydrate?: 'load' | 'idle' | 'visible' | 'interaction' | 'hover' | 'never'; render?: false; static?: false }; shadowRoot?: ShadowRootOptions; styleUrl?: string; templateUrl: string }
```

The options of @WebComponent.

### ShadowRootOptions (type)

```ts
Pick<ShadowRootInit, 'delegatesFocus' | 'serializable' | 'slotAssignment'>
```

The options of the shadow root of a component (`shadowRoot` of @WebComponent): the mode is always `open`.

### HostDirectiveOptions (type)

```ts
{ directive: Constructor<CustomDirective>; properties?: HostDirectiveMember[]; events?: HostDirectiveMember[] }
```

A host directive of a component, with the properties and the events of the directive it exposes: a model is exposed as a property (`'value'`) and its change event as an event (`'valueChange'`).

### HostDirectiveMember (type)

```ts
string | { name: string; alias: string }
```

A property or an event of a host directive exposed on its component: its name, or the name with the alias it is exposed with.

### DirectiveOptions (type)

```ts
{ selector: string }
```

The options of @Directive.

### getTransferState (function)

```ts
getTransferState<Value>(key: string): Value | undefined
```

Reads a value of the transfer state of a page rendered on the server, with the same code on both sides: on the server, the one of the key in the `state` `renderToString` renders the page with (it belongs to the request); in the browser, the one the server wrote into the page. `undefined` when the page was not rendered on the server (a navigation in the browser) or the key is missing: the code then loads the data itself. The values stay until the page reloads.

### onLeave (function)

```ts
onLeave(element: Element, handler: (element: Element) => Promise<void> | void): void
```

Registers the function called when an `@if`, `@switch`, `@for` or structural directive is about to remove the element: the element stays in the DOM until the promise settles (at most 5 s), then it is removed; no promise, a throw or a rejection remove it at once (the error reported); a function wrapping the element where it is lets it leave through the wrapper, removed in its place; one moving it elsewhere (a layer above the page) takes charge of it, the block no longer removes it. Call it in the `onInit` of a directive, on `this.element`. Everything else of the block is disposed at once, queries stop finding the element at once, and the block goes on without it (new branch at its place, `@for` rows placed ignoring it, a returning key gets a new row). Only elements at the top of the removed block wait; a destroyed component, or a block removed with its parent, removes them at once without calling the function. A second call replaces the first. The function belongs to the directive that registered it: a directive stopping while its element stays (a conditional binding no longer applying it) takes it away, and the element then leaves at once; a block removing the element calls it before stopping the directives. No-op on the server. The built-in `@@animation(leave=…)` uses it.

### createScope (function)

```ts
createScope(name: string, options: ElementScopeOptions): ElementScope
// ElementScopeOptions = { elements?: Record<string, Constructor<CustomElement>>; directives?: Record<string, Constructor<CustomDirective | StructuralDirective>> }
// ElementScope = { readonly name: string; readonly registry: CustomElementRegistry; readonly directives: ReadonlyMap<…> | undefined }
```

Lets an application use two libraries, or two versions of one, declaring the same selector. A selector another class already takes is left to it (warning in development, warning in the build for two compiled libraries): the other class is used through a scope. The application creates it, never a library (`export const legacy = createScope('legacy', { elements: { 'acme-button': AcmeButtonV1 }, directives: { tooltip: TooltipV1 } })`), in a module the templates import: the name is the string, keys may differ from the selectors of the classes, a class may be global too. Written statically (string name, object literals of classes the module imports or declares): the compiler reads it. Templates write `<legacy:acme-button>` (closing `</acme-button>`), `@@legacy:tooltip`, `*legacy:guard`; a component created in a scope renders in it the tags and selectors the scope holds, the rest globally, so put every clashing piece of the old version in it. `createComponent(Class, { scope })` creates one from code. `@Query(Class)` finds the elements of that class alone, global or of any scope; `@Query('acme-button')` the ones of both versions. In development a template using a class without a scope whose name another class holds globally logs an error naming both. On the server: `data-xd-scope`, a shadow root without registry, each element given its registry at hydration; a static component naming a scope is interactive. No customized built-in element; HTML strings (`innerHTML`, `@@innerHtml`) use the global registry. Safari 26, Chrome/Edge 146, Firefox 159; elsewhere it throws: polyfill `@webcomponents/scoped-custom-element-registry`.

### trustUrl (function)

```ts
trustUrl(url: string): SafeUrl
```

Angular's `bypassSecurityTrustUrl`: bound to an attribute holding URLs (`href`, `src`, `srcset`…), in a template or by a `@HostAttribute`, the URL is written as it is, even `javascript:`, without the check of `security.urls` of `xaendar.json`. Where it loads a resource (`<iframe src>`, `<object data>`, `<link href>`…) it is still checked as `security.resourceUrls` asks: use `trustResourceUrl` there. Call it where the application builds the URL, only for URLs it controls: the lint rule `no-unsafe-url` reports one whose start (here the scheme, for `trustResourceUrl` the origin) is not written in the code.

### trustResourceUrl (function)

```ts
trustResourceUrl(url: string): SafeResourceUrl
```

Angular's `bypassSecurityTrustResourceUrl`: the URL passes both `security.urls` and `security.resourceUrls`, whatever its origin. An origin always loaded from is better listed once in `security.trustedOrigins`.

### sanitizeUrl, sanitizeResourceUrl (functions)

```ts
sanitizeUrl(url: string | SafeUrl): string | null
sanitizeResourceUrl(url: string | SafeUrl): string | null
```

Angular's `sanitize(SecurityContext.URL | RESOURCE_URL, url)`, for URLs the code uses itself (`location.href`, `window.open`, a frame it creates): the URL, or `null` when it runs code (`javascript:`, `vbscript:`, a `data:` that is not an image, audio or video in base64, SVG included); `sanitizeResourceUrl` also gives `null` for an absolute URL whose origin is not in `security.trustedOrigins` (`//host` read as `https:` whatever the page, as on the server). Always checked, whatever `security.urls`/`resourceUrls` ask. A `trustUrl` value passes `sanitizeUrl`, a `trustResourceUrl` value both.

### SafeUrl, SafeResourceUrl (types)

```ts
interface SafeUrl { readonly url: string; readonly resource: boolean; toString(): string }
interface SafeResourceUrl extends SafeUrl { readonly resource: true }
```

The values `trustUrl`/`trustResourceUrl` return, written as the URL they hold. The runtime recognizes only the values they create (`instanceof`), never an object with the same shape.
