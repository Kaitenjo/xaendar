# Runtime errors

Messages thrown or logged in the browser or on the server, signals included.

A build for production (`xd build`, one of Vite or webpack without the plugin, `__XAENDAR_DEV__` defined as `false`) leaves out the checks of the code that a first run in development always shows (the options of `@WebComponent`, the names given to `@HostAttribute`, `@Attribute`/`@Reflected` on `class`/`style`/`part` or on a directive, the groups of `createComponent`, an input bound by the name of its property), and throws the errors of the data with a short message (`@for: endless renders`, `@if: endless renders`, `@for: not iterable`, `effects: endless runs`, `createComponent: owner destroyed`, `No template 'name'`, `@Attribute: no input`): reproduce one in development to read its explanation below. `@xaendar/di` does the same: it leaves out the checks of a declaration (a provider without a token or with not exactly one way to have its value, providers of one token with and without `multi`, `@Provide` with initializers on a class already defined, a subclass declaring its own connection callbacks under a class waiting for its injectors, the hint naming an element not defined yet, the warning of an ancestor defined after an injection), and shortens its messages, which keep the token and the node (`inject(Token): no provider creating`, `<x-page> injects Token: not connected` (`the injector given to <x-page> injects Token: not connected` for an injector out of the DOM below a node not connected), `No provider of Token for <x-page>`, `Token: root value already created`, `Class: providers already given`, `provideRoot(): called twice`, `<x-page>: initializers failed`, `createInjector(): initializers refused`).

## Runtime

### `<acme-button> is AcmeButton globally, while the template imports LegacyButton: write it with the name of a scope holding LegacyButton (createScope), e.g. <legacy:acme-button>, or import the class defined globally`

- **Cause:** An error in development: the template uses without a scope a class whose name another class holds globally (another library, or another version loaded first).
- **Fix:** Write the tag with a scope holding the imported class, or import the global one.

### `<acme-button> is already defined by AcmeButton: AcmeButton is not defined globally, use it through a scope (createScope)`

- **Cause:** A warning in development: a second class declares a selector already taken (two versions of a library).
- **Fix:** Create a scope holding it and write the name of the scope before its tag.

### `Error: createScope('legacy') needs the scoped custom element registries, which this browser lacks: load the polyfill @webcomponents/scoped-custom-element-registry before the application`

- **Cause:** A browser older than Safari 26, Chrome/Edge 146 or Firefox 159.
- **Fix:** Load the polyfill first, or keep one version of each library.

### `Error: AcmeButton is not an element of scope "legacy": add it to the elements of createScope('legacy', …)`

- **Cause:** createComponent received a scope not holding the component.
- **Fix:** Add the class to the elements of the scope, or leave out scope.

### `Error: <acme-button> is an element of AcmeButton, which defined it first: create LegacyButton through a scope holding it, createComponent(LegacyButton, { scope, … })`

- **Cause:** createComponent received no scope for a component whose selector another class (another library or version) holds globally.
- **Fix:** Pass a scope holding the component (createScope), or create the class defined globally.

### `XCard does not seem to have a Render Function`

- **Cause:** The component did not compile, or the class is a subclass without its own @WebComponent.
- **Fix:** Look for the compiler message printed before it.

### `ReferenceError: Signal is not defined`

- **Cause:** A signal was created before loadSignals() ran: by a module as it is imported, as a store or @xaendar/i18n, or by a component already in the page, created as soon as its class is defined.
- **Fix:** Call it in a module loaded before the application.

### `Error: No directive registered for selector "exTint"`

- **Cause:** The template imports the directive, but its module was never loaded at runtime.
- **Fix:** Import the module in the template with @import (not @import lazy), or load it before the template is rendered.

### `Error: Directive TintDirective registered for selector "exTint" is not a StructuralDirective`

- **Cause:** A custom directive applied with *, or a structural one with @@.
- **Fix:** Use @@ for CustomDirective and * for StructuralDirective.

### `Error: Selector "exTint" is already used by directive TintDirective`

- **Cause:** Two directive classes registered with the same selector.
- **Fix:** Rename one of them.

### `Error: No template named 'row' is passed as content to <my-list>, as its required content template query needs`

- **Cause:** A @Query.contentTemplateRequired read while no <template row(…)> is declared among the children of the element of the component.
- **Fix:** Declare the template among the children of the element, or use @Query.contentTemplate, which holds null without one.

### `Error: <my-card> is an interactive component a static one renders, which hydrates by itself in the browser: it cannot receive templates as content`

- **Cause:** A static component passes a template as content to an interactive component, which hydrates by itself in the browser, without the template of the static one.
- **Fix:** Declare the template in the interactive component, or make the component passing it interactive.

### `Error: No element matches the required query 'input' of <x-search>`

- **Cause:** A @Query.required was read while no element of the shadow root matched it: before the render (in onInit, in an effect created there, in the template), or while the element was not in the template.
- **Fix:** Read it from afterRender on, in event handlers or in a computed signal read from them. If the element is not always there, use @Query.

### `Error: The required input "name" of ProfileComponent is not bound by a group without condition of createComponent`

- **Cause:** createComponent creating a component, or applying a directive, without binding a @Property.required input in a group without condition: a group with a condition does not bind it whatever happens.
- **Fix:** Bind the input in a group without condition.

### `Error: The required input "name" of ProfileComponent is not bound by the inputs of renderToString`

- **Cause:** renderToString rendering a component without a @Property.required input among its inputs.
- **Fix:** Pass the input among the inputs of renderToString.

### `Error: "userId" is the property of an input of ProfileComponent declaring an alias: bind it by its alias`

- **Cause:** createComponent or renderToString binding an input by the name of its property, while the input declares an alias: code outside the class binds an input by the name the templates use.
- **Fix:** Bind the input by its alias.

### `Error: CardComponent does not declare a property named "hedaing"`

- **Cause:** An input set on a component already constructed, or on a directive, that it does not declare: a name in the properties of createComponent or the inputs of renderToString that is neither an input (by the name the templates bind it with) nor an input a host directive exposes, e.g. a misspelled input or a member that is not an input; the types accept it, since they cannot see the exposures. Templates and code outside them go through the same check.
- **Fix:** Use the name of an input or of an exposed input; set any other member on the element itself.

### `Error: No element matches the required content query '[header]' of <x-card>`

- **Cause:** A @Query.contentRequired was read while no element of the content matched it: before the parent passed its content, afterRender included, or while the element was not passed.
- **Fix:** Read it in event handlers. If the content is optional, or to follow it as it arrives, use @Query.content.

### `Error: @HostAttribute('style.width.foo') sets width in "foo", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh`

- **Cause:** A @HostAttribute of a style property whose unit is not one of CSS. Thrown in development, when the class is defined.
- **Fix:** Write a unit of CSS in lowercase: @HostAttribute('style.width.px').

### `Error: @HostAttribute('class.on') on second binds the class on, which another member binds already`

- **Cause:** Two members of a class, or of the classes it extends, binding the same class, style property or string of class/style with @HostAttribute. Thrown in development, when the class is defined.
- **Fix:** Bind each class and property with one member, computing its value in a getter.

### `Error: @HostAttribute('class.') names no class`

- **Cause:** A @HostAttribute with class. and no class after it. Thrown in development, when the class is defined, as soon as its module is imported; an empty name throws @HostAttribute('') names no attribute.
- **Fix:** Name the attribute, or the class after class.: @HostAttribute('class.on').

### `Error: @HostListener('') names no event`

- **Cause:** A @HostListener with an empty name, or with nothing after window: or document:. Thrown in development when the class is defined.
- **Fix:** Name the event: @HostListener('click'), @HostListener('window:resize').

### `Error: @HostListener('keydown.ctrl.s'): "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code`

- **Cause:** A @HostListener on a key event naming a part that is not a modifier, no key (`keydown.`: The key event "keydown." names no key…) or a modifier twice (names "shift" twice). Thrown in development when the class is defined; the name after the prefix is checked (`document:keydown.ctrl.s` reports keydown.ctrl.s).
- **Fix:** Use `alt`, `control`, `meta`, `shift`, `code` once each, then the key: @HostListener('document:keydown.control.s').

### `Error: @HostAttribute('role') cannot decorate the static member defaultRole`

- **Cause:** A @HostAttribute on a static field, getter or accessor: the host element belongs to an instance. Thrown in development only.
- **Fix:** Decorate an instance member, which may read the static one.

### `Error: @HostListener('click') cannot decorate the static method handle`

- **Cause:** A @HostListener on a static method: the host element belongs to an instance. Thrown in development only.
- **Fix:** Decorate an instance method.

### `NotSupportedError: Failed to execute 'define' on 'CustomElementRegistry': the name "x-card" has already been used with this registry`

- **Cause:** Two classes defined with the same selector at runtime.
- **Fix:** Rename one of them.

### `NotSupportedError: Failed to execute 'attachShadow' on 'Element': Shadow root cannot be created on a host which already hosts a shadow tree.`

- **Cause:** attachShadow called by a component, which already has an open shadow root.
- **Fix:** Use this.shadowRoot.

### `@import rules are not allowed here.`

- **Cause:** A browser warning: a component stylesheet is a constructed stylesheet, which drops the @import rules of a .css file.
- **Fix:** Put every rule in the CSS file of the component, or use Sass or Less, whose imports are resolved at build time.

### `ReferenceError: Element ref "field" is read before the element it names is rendered`

- **Cause:** An event handler run while the template is still being rendered, for an event a child component emits from its onInit, reading an element ref whose element is not created yet.
- **Fix:** Emit the event after the render (afterRender), or read the variable later.

### `ReferenceError: @let "total" is read before its declaration is rendered`

- **Cause:** An event handler run while the template is still being rendered, for an event a child component emits from its onInit, reading a @let the render has not reached yet.
- **Fix:** Emit the event after the render (afterRender), or read the @let later.

### `Error: An @if or a @switch rendered 16 times in a row: the content of each branch changes the conditions selecting another one`

- **Cause:** When a branch renders, its content writes a signal the conditions read (an input set by a child component, a directive's onInit), and the branch it selects then writes them back: the block renders again after each write, and stops after 16 renders.
- **Fix:** Decide the condition outside the branches, in the component: a branch should not write what selects it.

### `Error: A @for rendered 16 times in a row: its rows keep changing its items`

- **Cause:** When rows render, a row writes the signal the items read (adding or replacing an item from a child component or a directive's onInit), and every render changes them again: the @for renders again after each write, and stops after 16 renders.
- **Fix:** Compute the items in the component, before the @for renders them: a row should not write the list it belongs to. Without track, an item written again as another object is a new row, rendered again: track a key it keeps, as in track item.id.

### `Error: A @render rendered 16 times in a row: its content keeps changing its template or its arguments`

- **Cause:** When the content of a @render renders, it writes a signal the expression giving the template, or an argument, reads (an input set by a child component, a directive's onInit), and every render changes it again: the @render stops after 16 renders.
- **Fix:** Compute the template and the arguments in the component, before the @render: its content should not write what they read.

### `Error: A @let changed 16 times in a row: what reads it keeps changing its value`

- **Cause:** When a @let changes, what reads it renders and writes a signal the expression of the @let reads (an input set by a child component, a directive's onInit), and every render changes it again: the @let stops after 16 changes.
- **Fix:** Compute the value in the component, or write the signal from an event: what a @let shows should not write what it reads.

### `Error: An @await rendered 16 times in a row: the content of each branch changes the resources selecting another one`

- **Cause:** A branch of the @await changes, while it renders, the params of the resources it waits for (an input set by a child component, a directive's onInit), selecting another branch, whose render changes them again: the block stops after 16 renders.
- **Fix:** Decide the params of the resources outside of the block, in the class or in what a user does, never in what a branch renders.

### `Error: @xaendar/http: the server resolves the relative URL "api/users" against the origin of the site, which the project does not give: set "ssr.origin" in xaendar.json, or give provideHttp(withServerOrigin('https://…'))`

- **Cause:** On the server, out of the development server, an `httpRequest()` or the `HttpClient` sends a request with a relative URL while neither `ssr.origin` of `xaendar.json` nor `withServerOrigin()` gives the origin to resolve it against. The origin of the request is never used: its `Host` header is written by whoever sends it (the development server uses the address it listens on). The resource is in `error` on the server, not transferred, and the browser loads it.
- **Fix:** Set `"ssr": { "origin": "https://example.com" }` in `xaendar.json`, or give the address the server reaches its API by: `provideRoot([...provideHttp(withServerOrigin('http://localhost:3000'))])`. Or write an absolute URL.

### `TypeError: withServerOrigin(): "/api" is not an http: or https: origin`

- **Cause:** `withServerOrigin()` or `withForwardedCookies()` (`withForwardedCookies(): "…" is not an http: or https: origin`) received a relative URL, a host without scheme, or a scheme other than `http:`/`https:`.
- **Fix:** Give an absolute origin: `withServerOrigin('http://localhost:3000')`, `withForwardedCookies(['https://api.example.com'])`.

### `TypeError: createInjector() is given an initializer, which an injector out of the DOM never starts, never being connected: give it to the providers of a class (@Provide) or of the root (provideRoot())`

- **Cause:** The providers given to `createInjector` of `@xaendar/di` hold a `provideInitializer(…)` (the types refuse it too; a cast or plain JavaScript reaches the check). An injector out of the DOM is never connected, so it would never call it; checked in production too (`createInjector(): initializers refused`), since an initializer ignored would leave what it sets up undone.
- **Fix:** Call the set-up yourself once the injector is created (`inject(injector, Store).restore()`), or move the initializer to the `@Provide` of a class or to `provideRoot`.

### `TypeError: The provider of DIToken(API_URL) is { token, useValue }: give it one of value, class, factory and existing, the last three not undefined`

- **Cause:** In development, a list of providers of `@xaendar/di` holds an object giving its value in no way, or in two (the types refuse it too): `useValue` as in Angular, `value` and `factory` together, a `class`, `factory` or `existing` which is `undefined`. A build for production checks nothing: the injection gives `undefined`, or the value of one of the two.
- **Fix:** Keep one field: `{ token: API_URL, value: '/api' }`. An `undefined` class or `existing` comes from two modules importing each other: move the one injected to a module of its own.

### `TypeError: @Inject is given no token: it comes from a module not evaluated yet, when two modules import each other, …`, `TypeError: A provider has no token: { token, value }. …`

- **Cause:** In development, the token given to `@Inject`, or the one of a provider of `@xaendar/di`, is `undefined`: the file of a component exports the token, and a child of its template imports it back, so the child is evaluated before the token exists. With `xd start` the same mistake may show as `ReferenceError: Cannot access 'PRODUCT_ID' before initialization`.
- **Fix:** Declare the token in a file of its own (`product-id.token.ts`), which both import.

### `No provider of DIToken(API_URL) for the document (OrderService → ApiClient → DIToken(API_URL))`

- **Cause:** No provider gives the token from the node named. In parentheses, in development only, the values being created that led to it: here `OrderService` injects `ApiClient`, which injects `API_URL`. The node is the one providing the last of them, where the lookup of the token started: a service of the root does not see the providers of the elements.
- **Fix:** Give the token on that node or above it (`provideRoot` for a service of the root), or declare the service on the element whose providers it needs.

### `The option "providers" of a fixture replaces the providers of @xaendar/di, which is not loaded: …`, `The option "providers" of a fixture works in development only: …`

- **Cause:** `createFixture`, `renderFixture` or `hydrateFixture` is given `providers` in a spec where neither the component nor the spec imports `@xaendar/di`, or with the packages in production mode: nothing would read them.
- **Fix:** Import the token or the service from the module the component injects it with; run the specs without `NODE_ENV=production`.

### `No provider of Router for <xd-router-outlet>. Two copies of @xaendar/di run on this page, and neither sees the providers of the other: …`

- **Cause:** In development, the values are given with one copy of `@xaendar/di` and injected with another: two versions installed, one of them inside the folder of another package, or a library with the package bundled in it. The same sentence ends `inject(Router) is called while no provider creates a value` and `provideRoot() is given an initializer nothing starts`. A build for production has the same problem and leaves the sentence out.
- **Fix:** `npm ls @xaendar/di` shows the copies: put every `@xaendar/*` package at the same version (`xd update`), and list `@xaendar/di` among the `peerDependencies` of a library, out of its bundle.

### `<x-counter> injected CartService before <x-page>, which provides it, was defined: it did not get its value, and keeps the one found further up, or none` (warning)

- **Cause:** In development, `inject`/`@Inject` of `@xaendar/di` looked the token up while an ancestor written in the HTML of the page, whose class provides it, was not defined yet: the value came from further up (the root), or the injection was optional. ES modules define the inner element first when the module of the ancestor imports it.
- **Fix:** Define the ancestor first, or inject once it is defined: `customElements.whenDefined('x-page').then(() => this.cart = inject(this, CartService))`. Inside a Xaendar template the host is always defined before its content.

### `TypeError: @xaendar/router: the preloads of the routes need withPreloads() in provideRouter`

- **Cause:** A route of the table given to `provideRouter`, or one nested in it, declares a `preload` while the features do not hold `withPreloads()`; or a guard (`canMatch`, `canActivate`, `canDeactivate`) or a `redirectTo` without `withGuards()` (`the guards and redirects of the routes need withGuards() in provideRouter`). Thrown when the router starts, in the browser and on the server, in production too: a guard ignored would let everything in, a page would read values nobody loaded.
- **Fix:** Add the feature, with the same features in `main.ts` and the server entry: `provideRouter(routes, withPreloads())`, which includes the guards, or `provideRouter(routes, withGuards())` for routes with no preload.

### `TypeError: @xaendar/router: the providers of the routes need withRouteProviders() in provideRouter`

- **Cause:** A route of the table given to `provideRouter`, or one nested in it, declares `providers` while the features do not hold `withRouteProviders()`. Thrown when the router starts, in the browser and on the server, in production too: the services of the route would otherwise be looked up in the root, one instance shared by every route and never disposed of.
- **Fix:** Add the feature, with the same features in `main.ts` and the server entry: `provideRouter(routes, withGuards(), withRouteProviders())`; or move the services to the root or to the `@Provide` of the page.

### `HttpError: HTTP 404 Not Found for /api/users/7`

- **Cause:** The response of a request of `httpRequest()`, `HttpClient.json` or `HttpClient.text` has a status out of 200-299 (an `HttpError` in `error()` of the resource, a rejection of the client).
- **Fix:** Show it with `@error (error)` (`error instanceof HttpError && error.status === 404`), show the API's message from `error.body`, its JSON or text read already (`(error.body as Problem | undefined)?.title`), or call `HttpClient.fetch`, which gives the response whatever its status.

### `Error: A conditional binding applied 16 branches in a row: each branch changes the conditions selecting another one`

- **Cause:** When a branch of a conditional binding of a tag is applied, one of its directives writes a signal the conditions read (in its onInit), and the branch it selects then writes them back: the branch is selected again after each write, and stops after 16 branches applied.
- **Fix:** Decide the condition outside the branches, in the component: a directive of a branch should not write what selects it.

### `Error: ToastComponent does not seem to be decorated with @WebComponent`

- **Cause:** createComponent, or @Query(Class), given a class that is not decorated with @WebComponent itself: a base class, or a subclass of a component without its own decorator.
- **Fix:** Pass the decorated class, or decorate the subclass with its own @WebComponent.

### `Error: Property "level" is bound by more than one group`

- **Cause:** createComponent with the same input in two groups of properties: the first group to stop holding would reset it while the other still binds it.
- **Fix:** Bind it in one group, with a getter choosing the value: { level: () => this.urgent() ? 'urgent' : 'info' }.

### `Error: Directive ParityDirective is not a CustomDirective`

- **Cause:** A structural directive in the directives of createComponent: there is no template to render or not.
- **Fix:** Pass custom directives only; decide whether to create the component in code.

### `Error: Directive TipDirective is applied more than once on <x-card>: it is already a host directive of the component`

- **Cause:** A template (@@tip) or createComponent applying a directive the component already declares in hostDirectives.
- **Fix:** Bind the inputs the component exposes for its host directive instead of applying the directive again.

### `Error: XCard declares the host directive TipDirective more than once`

- **Cause:** The same directive listed twice in hostDirectives, or listed by the component and by a class it extends, whose host directives it inherits. Reported by the build, thrown in development when the class is registered.
- **Fix:** List it once: drop it from the subclass, which already has the one of its parent.

### `Error: XCard declares RepeatDirective among its hostDirectives, which is not a custom directive: a host directive extends CustomDirective, never StructuralDirective`

- **Cause:** A class in hostDirectives that does not extend CustomDirective, such as a StructuralDirective. Thrown in development when the class is registered.
- **Fix:** Apply a structural directive in the template; make a host directive extend CustomDirective.

### `Error: XCard declares hostDirectives, but nothing installed what applies them: compile the .xd.component.ts file declaring it with the CLI, or with xaendarPlugin of @xaendar/build-tools`

- **Cause:** A component with hostDirectives in code the plugin of Xaendar did not compile. Thrown in development when the class is declared.
- **Fix:** Declare the component in a .xd.component.ts file, compiled by the CLI or by xaendarPlugin().

### `Xaendar: <x-card> declares ssr: { hydrate: 'visible' }, but nothing installed what waits for it, so it hydrates at once: compile the .xd.component.ts file declaring it with the CLI, or with xaendarPlugin of @xaendar/build-tools`

- **Cause:** A warning in development: a component with a hydration trigger in code the plugin of Xaendar did not compile.
- **Fix:** Declare the component in a .xd.component.ts file, compiled by the CLI or by xaendarPlugin().

### `Error: TipDirective does not declare an input named "text"`

- **Cause:** A name in the properties of a host directive that is not the name one of its inputs is bound with (its alias, when it declares one); does not declare an event named "…" is the same for events. Reported by the build, thrown in development when the class is registered.
- **Fix:** Use the name the templates bind the input with; rename it on the component with { name, alias }.

### `Error: XCard already has an input named "hint", which TipDirective cannot expose`

- **Cause:** An exposed input of a host directive named like an input of the component (or of a class it extends) or like an input another host directive exposes, the ones of its parent included; already has an event named "…" is the same for an exposed event named like an event of the component or another exposed event. Reported by the build, thrown in development when the class is registered.
- **Fix:** Expose it under another name: { name: 'text', alias: 'tipText' }.

### `Error: XCard already has a member named "label", which TipDirective cannot expose as an input`

- **Cause:** An exposed input named like a field, a getter, a method or an accessor of the component, of a class it extends or of HTMLElement (`title`, `id`…), the ones only some browsers have included (`when`, `cue`…): the component gets an accessor named after each exposed input, which would hide the member or be hidden by it. Reported by the build; thrown in development when the class is registered, or for a field when an element of the class first connects.
- **Fix:** Expose it under another name, or rename the member.

### `Error: Invalid symbol for InputSignal set method`

- **Cause:** set called on an InputSignal through a cast: inputs are written only by the bindings of the parent.
- **Fix:** For a value the component changes too, copy the input into a local signal in an effect, and write the local one.

### `ReferenceError: HTMLElement is not defined`

- **Cause:** On the server, a module of @xaendar/core or of a component evaluated before loadServerDom(): imported statically by the entry, or before the call.
- **Fix:** Call loadSignals() and loadServerDom() first in the entry of the server, and import @xaendar/ssr and the components afterwards, with import().

### `ReferenceError: document is not defined`

- **Cause:** On the server, the constructor, a field initializer or onInit of a component reading document (or window), or a module reading it when evaluated: the server DOM has no document.
- **Fix:** Check typeof document first, or move the code to an effect or to afterRender, which only run in the browser.

### `Error: closest() needs the tree of the page, which the server does not build (called on <section>): call it in an effect or in a listener, which run in the browser only. What the element shows before the scripts is written with its attributes, classList, style, dataset and textContent.`

- **Cause:** On the server, the constructor or onInit of a directive or of a component calls on its element a method needing the tree of the page or its layout (closest, matches, querySelector, append, getRootNode, getBoundingClientRect, focus…): the server writes HTML and builds no tree.
- **Fix:** Call it in an effect, which only runs in the browser. Write what must be in the HTML with the attributes of the element, its classList, style and dataset.

### `Error: This process already renders another application built with @xaendar/ssr, whose elements, services and routes would mix with the ones of this one: run each application in a process, or in a worker thread, of its own`

- **Cause:** A server imported the entries of two applications built by `xd build`: each holds its own copy of the packages, while the elements and what the packages share on `globalThis` are one per process, so the second would render the pages, the services and the routes of the first.
- **Fix:** Give each application a process or a worker thread (`node:worker_threads`), as `server.ts` does for the languages, and choose between them by host or by path in front of them.

### `TypeError: The nonce of the page must be a string, not [object Request]: create it in render(url, request), whose second argument is the request of the page, and return the page with its Content-Security-Policy`

- **Cause:** The option `nonce` got something else than a text, most often the second argument of `render`: `xd start` and `server.ts` call `render(url, request)`, with the request of the page there.
- **Fix:** Create the nonce in `render`, `randomBytes(16).toString('base64')`, and return the page with the `Content-Security-Policy` holding it in its `headers`.

### `Error: ProductPageComponent is not defined: decorate it with @WebComponent, and install the server DOM with loadServerDom() before importing its module`

- **Cause:** renderToString() received a class the server does not define as a custom element: a class without @WebComponent.
- **Fix:** Decorate the class with @WebComponent.

### `Error: ProductPageComponent has no template compiled for the server: build its module with the Vite plugin of @xaendar/build-tools in the server environment`

- **Cause:** The module of the component was built without the server rendering of the Vite plugin, so it registered no template for the server: the plugin without its ssr option, Vite without the plugin, or a spec run by xd test, which compiles the templates for the browser.
- **Fix:** Declare ssr in xaendar.json, or pass ssr to xaendarPlugin(). Check the server rendering with xd start or xd prerender, not in a spec.

### `Error: dist/server/entry-server.js does not export render(url): export the function rendering a page on the server from src/entry-server.ts`

- **Cause:** npm run serve with a build whose entry of the server does not export render: the export removed or renamed, and the project built without running xd start or xd prerender, which report it.
- **Fix:** Export from src/entry-server.ts the function render(url), which returns the HTML of the page of a URL, then build the project again.

### `Error: <path>/index.html holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified`

- **Cause:** The server starting on a build whose index.html lacks the outlet, removed after xd build, which reports it, by a step minifying the HTML: every page would be answered empty. With a build per language, the first request of the language throws it, answered with a 500.
- **Fix:** Keep the comments of index.html in every step after the build, then build the project again.

### `Error: htmlAttributes of the page: "x onload" is not a valid attribute name`

- **Cause:** fillPageTemplate() or streamPageTemplate() given a page whose htmlAttributes hold a name no attribute can have: empty, or with a space, a slash, an equals sign or a > in it, which would write another attribute or end the tag. The server answers the page with a 500.
- **Fix:** Write the names in the code, never from what the visitor sends, and the data in the values, which are escaped.

### `Error: The template of the page holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified`

- **Cause:** fillPageTemplate() or streamPageTemplate() given a template without the outlet they are given too: the page would be written nowhere. The dev server throws it for an index.html without <!--xd-ssr-->.
- **Fix:** Write the outlet in the <body> of the template, and pass the same text to the function.

### `Error: inputs.product.onSave is a function, which cannot be written into the HTML: pass the data it is built from, and build it in the component`

- **Cause:** renderToString() received an input, or a value of the transfer state, that is a function or a symbol: the HTML carries data only.
- **Fix:** Pass the data the function is built from, and build it in the component, which runs on the server and in the browser.

### `Error: inputs.price is an instance of Money, which cannot be written into the HTML: pass a plain object, an array, a Date, a Map or a Set`

- **Cause:** renderToString() received an input, or a value of the transfer state, that is an instance of a class other than Date, Map and Set: the browser could not build it again from the HTML.
- **Fix:** Pass its data as a plain object, and build the instance in the component.

### `Error: inputs.category contains itself, which cannot be written into the HTML`

- **Cause:** renderToString() received an input, or a value of the transfer state, holding an object that contains itself, such as a tree whose nodes point to their parent.
- **Fix:** Pass the data without the cycle, such as the ids of the parents, and link the objects again in the component.

### `Error: inputs.body holds Symbol(safe html), a symbol key, which cannot be written into the HTML: a trustHtml() or trustUrl() value is built in the component, from the data it is made of`

- **Cause:** renderToString() received an input, or a value of the transfer state, holding a plain object with a symbol key, such as the value of trustHtml(): JSON leaves the key out, and the browser would read an empty object.
- **Fix:** Pass the HTML as a string, and build the trusted value with trustHtml() in the component, which runs on the server and in the browser.

### `Error: The key xaendar.resource of the transfer state holds the values of the resources: give the value another key`

- **Cause:** The state option of renderToString()/renderPage(), or the state a component or an initializer set on the page, uses the key under which the server writes the values of the resources holding a key, which the browser reads.
- **Fix:** Give the value another key.

### `Xaendar: a directive of <p> writes its content, and the template gives it children too: the page of the server holds both, and the hydration keeps the children alone. Leave the element empty in the template, or write the content in another one` (warning)

- **Cause:** While the server renders in development, a custom directive assigns `innerHTML`, `textContent` or `innerText` to an element or a component the template gives children.
- **Fix:** Leave the element empty in the template, or apply the directive to another element, next to the children.

### `Xaendar: the value of the resource user:1 is not transferred, the browser loads it again: …` (warning)

- **Cause:** A resource with a key settled on a value the transfer state cannot carry (an instance of a class, a function, a cycle), or its key function, or the text of its error, threw. The page is written all the same, without the value: every resource giving the key loads again in the browser.
- **Fix:** Resolve the resource with plain data, and build the instance in the component; check the key function for the params the page loads.

### ``Xaendar: a resource declaring `stream` has no `key`: the page waits for it, since the browser could not start from its value`` (warning)

- **Cause:** A `resource()` with `stream: true` rendered by `renderToStream()` gives no `key`, or a key function returning `undefined` for its params. The browser could not tell which value of the page is its own, so the page waits for the resource as for any other.
- **Fix:** Give it a `key` built from the params (`` id => `reviews:${id}` ``), or remove `stream`.

### `until(): this resource never loads: it was disposed, or its owner is null on a server, where only the resources of the components load`

- **Cause:** `until()` waits for a resource nothing will load any more: its `[Symbol.dispose]()` was called, or its `owner` is `null` and the code runs on the server. In production the message is `until: never loads`.
- **Fix:** On the server decide from the request (a guard receives `request`); elsewhere wait for the resource before it is disposed.

### `Xaendar: a resource failed, and nothing reads its error() nor its status(): <error>` (development)

- **Cause:** The loader of a `resource()`, its params or the request of an `httpRequest()` failed, and the page reads the value alone: it shows nothing, as for an empty one.
- **Fix:** Correct what the error names, and show the failure: the `@error` of an `@await`, or `user.status()` and `user.error()`.

### `Xaendar: two resources of the page give the key user:1 with other values: it is not transferred, the browser loads again every resource giving it. Give each data a key of its own` (warning)

- **Cause:** Two resources of the page give the same key for different data: a constant key for params that vary, or one key shared by two loaders. The browser compares no params, so the key is left out of the page: every resource giving it loads again, showing `loading` over the server's HTML.
- **Fix:** Build the key from the params (`` id => `user:${id}` ``), and give each kind of data a prefix of its own. For two `httpRequest()` reading one URL with two `parse`, give each a `key` (`key: 'count'`).

### `setLocale: "x y" is not a language tag`

- **Cause:** setLocale() of @xaendar/i18n was given a text that is no BCP 47 tag. Its promise is rejected with a RangeError and the language stays.
- **Fix:** Give a tag such as 'it' or 'pt-BR', and handle the rejection of a tag that comes from outside (a setting, a cookie).

### `setLocale: the application has no locale for "fr": it has en, it`

- **Cause:** With "mode": "runtime", setLocale() was given a language that is neither the sourceLocale nor one of locales, nor of the same language as one of them. Its promise is rejected with a RangeError and the language stays.
- **Fix:** Offer the languages of xaendar.json only, or add the language to locales with its catalog. matchLocale() of @xaendar/common tells whether one answers.

### `The locale "x y" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common`

- **Cause:** renderPage() or renderToString() was given a locale that is no language tag, often one read from the request as it is.
- **Fix:** Choose the locale with negotiateLocale() for the Accept-Language header, or matchLocale() for a cookie, among the languages of the application.

### `@xaendar/http: GET api/users/1 failed while the server rendered /users: HTTP 502 Bad Gateway for https://example.com/api/users/1`

- **Cause:** An httpRequest() of the page failed on the server: its API is down, answers 5xx, or does not answer before the timeout of the request or before the page gives up, its answer is not the JSON expected, or a relative URL has no origin to be resolved against. The page is sent all the same, with what its template shows for an error, or with a 500 and no content when it gave up waiting, and the browser sends the request again. A status 4xx is not written, being the answer of an API that works.
- **Fix:** Read the error after the path of the page. For an address the server cannot reach, set ssr.origin in xaendar.json, or give provideHttp(withServerOrigin('http://localhost:3000')) when the server reaches its API by another one.

### `@xaendar/http: withServerOrigin() is called in the browser, which ignores it, while its JavaScript may show everyone the address it is given: give it to provideHttp() in the entry of the server alone (entry-server.ts)`

- **Cause:** `withServerOrigin()` or `withForwardedCookies()` is given to `provideHttp()` in the entry of the browser (`bootstrap.ts`), which has no use for it: the address, often of the internal network, may be read in the JavaScript of the site.
- **Fix:** Give them in `entry-server.ts` alone, and only `withInterceptors()` to both entries; no file both import holds the address.

### `TypeError: pathSegment(): ".." is not a segment of a path, whose URL would lead to another address`

- **Cause:** A value written into the path of a URL is empty, `.` or `..`, which a URL drops (`..` with the segment before it): a link made on purpose, or data not there yet. Nothing is sent; in an `httpRequest()` the error is in `error()`.
- **Fix:** Show it as any other error of the request. While the value is not there yet, return `undefined` from the function of the `httpRequest()`.

### `@xaendar/common: a page requested /api/me, which no API answers: the request reached the server of the pages, which answered it with a 404. Check its URL, the proxy in front of the server, and the origin ssr.origin or withServerOrigin() gives`

- **Cause:** An httpRequest() or the HttpClient of a page asked its site for a path the proxy does not send to an API, or misspelt, or ssr.origin or withServerOrigin() names the server of the pages. That server renders a page for any path it does not know, and the page would send the same request again, endlessly: it answers a 404 to a request marked with the header X-Xaendar-Page, which the HttpClient adds on the server.
- **Fix:** Correct the URL, send the path of the API to it in the proxy, or give the address of the API: provideHttp(withServerOrigin('http://localhost:3001')). An API in server.ts answers before the handler is called.

### `@xaendar/http: http://localhost:3000/api/me is requested without the cookies of the visitor, since the Cache-Control of /article lets a cache give the page to others: it shows what a guest gets, and the browser sends the request again. Give the request credentials: 'omit' if its answer is the same for everyone, or the route a Cache-Control of private`

- **Cause:** The route of the page, a guard or the entry gives a Cache-Control that says neither private nor no-store, and the page makes a request the cookies of the visitor would go with. With them, a CDN would keep what the first visitor sees and give it to everyone: the server sends the request without, and leaves its value to the browser. Written in development only.
- **Fix:** Give credentials: 'omit' to a request whose answer is the same for everyone: its value is then written into the page. Leave the others as they are when the page may first show a guest (a user menu), or give the route the Cache-Control private when its page is of one user.

### `@xaendar/http: /article is sent with Cache-Control: no-store in place of cache-control: public, s-maxage=600, since a guard or an initializer requested http://localhost:3000/api/me for its visitor, whose answer a cache would give to others. Give the request credentials: 'omit' if its answer is the same for everyone, or send it from a component`

- **Cause:** A guard, or an initializer of the root, asked the API with the cookies of the visitor, or was given one, or an answer in their language (`Vary: Accept-Language`), before the page had the headers of its route, which let a cache keep it. What they learnt may show anywhere in the page, so a CDN would give everyone what the first visitor sees: the page is sent with no-store. Written in development only.
- **Fix:** Give credentials: 'omit' to a request whose answer is the same for everyone, and an Accept-Language header of its own to one answered in the language of the visitor. Ask for what is of the user with httpRequest() in a component, which shows a guest first and loads it in the browser. A route whose guard has to know the visitor gives the Cache-Control private.

### `@xaendar/http: the cookies http://localhost:3000/api/basket sets do not reach the browser, since the page was sent before the answer: remove stream: true from the httpRequest() waiting for it`

- **Cause:** An httpRequest() with stream: true asks for an answer holding a Set-Cookie. The headers of the page left without waiting for it, so the browser never receives the cookie: a session renewed at each use would be lost. The value is not written into the page, and the browser requests it again. Written in development only.
- **Fix:** Remove stream: true from that resource: the page then waits for its answer and sends its cookies.

### `@xaendar/http: the value of POST upload is not written into the page, and the browser loads it again: only a request whose body is text or JSON can be told from the others`

- **Cause:** An httpRequest() with transfer: true sends a body that is neither text nor JSON: a FormData, a Blob, a stream. The values of the page are named by the request they answer, and two such bodies cannot be told apart. Written in development only.
- **Fix:** Send the query as JSON (a plain object) or as text, or remove transfer: true: the browser then loads the value again, with no warning.

### `@xaendar/router: withBases() is given the base /it/ twice, for "it" and "en": the URL tells the variant by its base`

- **Cause:** Two keys of withBases() have the same path, so the router could not tell which one a URL shows.
- **Fix:** Give each key a base of its own.

### `@xaendar/router: withBases() needs the base of one variant of the application at least`

- **Cause:** withBases() was given an empty object. Without any, as with catalogs.bases of a project whose "url" is "none", it is a TypeError of JavaScript: Cannot convert undefined or null to object.
- **Fix:** Give the bases, or leave withBases() out when every language has the same URLs.

### `@xaendar/router: switchBase() is given "fr", which is no key of the bases of withBases()`

- **Cause:** switchBase() of a key withBases() was not given, of a router without withBases(), or before the router has started.
- **Fix:** Add withBases() to provideRouter() with that key, and call switchBase() once the application is shown.

## Signals

### `Circular dependency detected while computing a Computed signal`

- **Cause:** A computed signal reading itself, directly or through others.
- **Fix:** Break the cycle with a writable signal.

### `Error: Effects never settle: each one writes a signal another one reads, always with a new value. The page keeps answering, and they go on until a value stays the same.`

- **Cause:** Two effects, or more in a circle, write each a signal another one reads, with a new value every time. Reported after a hundred thousand runs, they go on for a few milliseconds at a time, so that the page can answer, but the effects created after them wait. The message, reported once per loop, lists the functions of the last effects run; in production it is effects: endless runs.
- **Fix:** Derive one of the values from the other with computed(), or write a signal only when its value is wrong, so that the effects come to a value they all accept.

### `Xaendar: each run of this effect creates another effect, and the ones of its earlier runs still run. Read the signals in one effect, or create the inner one in a watch() and give what stops it to onCleanup.` (warning)

- **Cause:** An effect, a watch() or a resource() is created in the run of an effect(), of a this.effect() or of a watch(): each run creates one more, and nothing stops the ones before. The message ends with the function of the outer effect. It is given in development, once per outer effect, when two of its runs left one running; effects kept on purpose, as one for each item of a list, give it too.
- **Fix:** Read every signal in one effect. When the inner one must start again at each change, create it in the callback of a watch() and give what stops it to onCleanup: watch(this.room, (room, previous, onCleanup) => onCleanup(this.effect(() => …)), { owner: this, immediate: true }).

### `Cannot set value while signals are frozen`

- **Cause:** A signal written, or read (Cannot get value…), inside watched, unwatched or Watcher.notify.
- **Fix:** Defer the work with queueMicrotask.

### `Cannot unwatch a signal that is not being watched`

- **Cause:** Watcher.unwatch called with a signal the watcher does not watch, as one already unwatched.
- **Fix:** Unwatch only the signals the watcher watches: Signal.subtle.introspectSources(watcher) lists them.

### `Cannot watch something that is not a signal`

- **Cause:** Watcher.watch called with something that is neither a Signal.State nor a Signal.Computed, such as the function signal() or computed() returns.
- **Fix:** Pass the signals of the proposal, or watch what signal() and computed() return with watch() or effect() of @xaendar/reactivity.

### `Cannot store <url>: the server answers with something else than the file of the build.`

- **Cause:** The server answered the service worker with another content than the file of the build: the page of a login, a file a CDN still has of the version before, or an `index.html` it changes, with a nonce, a script or the name of the user. The version is not installed, and the one before goes on.
- **Fix:** Nothing when it passes: the browser tries again at the next visit. For a server or a CDN that always changes the pages, write `"pages": "network"` in `pwa`, or have it leave the files of the build as they are. A file written again at each deploy, such as a `config.json`, goes in `exclude`.

### `The service worker <url> could not be registered: the application works without it.`

- **Cause:** The browser refused the file of the service worker: the server answers with an error, with the page of the application in its place or, for Firefox, with `Vary: *`, or the `Content-Security-Policy` does not allow it. The error after the message tells which.
- **Fix:** Open the URL of the service worker: the server has to answer with the file of the build, sent as JavaScript. With a `Content-Security-Policy`, add `worker-src 'self'`.

### `The service worker <url> could not be installed: the application goes on without it, or with the version before. The console of the worker tells why.`

- **Cause:** A file of the build could not be stored: the server answers it with an error, as a file left out of the deploy, or with another content (`Cannot store <url>` in the console of the worker), the network failed meanwhile, or the browser has no room for it. A user with no version before has nothing offline.
- **Fix:** Read the error of the worker in the developer tools, and check that the site has every file of the build. The browser tries again at the next visit.

### `` The story <id> has no component to render: add `component` to the default export of its file, or a `render` to the story ``

- **Cause:** The default export of a file of stories names no component.
- **Fix:** Write `const meta: Meta<CardComponent> = { component: CardComponent }; export default meta;`.

### `The story <id> gives no value to "<input>", a required input of <Component>: add it to the args of the story, or to the ones of the default export of its file`

- **Cause:** An input declared with `@Property.required()` has no value in the story, and a component is never created without it.
- **Fix:** Add it to `args`: of the story, or of `meta` when every story can share it.
