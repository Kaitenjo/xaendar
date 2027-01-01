# Dependency injection

## `@xaendar/di`

Dependency injection for any custom element, Xaendar or not: providers declared by an element give their values to the element and to the nodes below it, its shadow root included; the root gives the values no element gives, once per document. A value that changes is a signal the provider gives: the injector never pushes values. No dependency on `@xaendar/core`.

The lookup goes from the node up through `parentNode` and from a shadow root to its host, then to the root: an element written in the light DOM of a component finds the providers of the component, not the ones around the slot showing it. Values are created the first time their token is injected, once per providing element; an element keeps nothing until then. On the server, `renderToString` gives the components the same tree, and the native elements whose directives it applies (a directive injects with `inject(this.element, token)` in `onInit`), and each page a root of its own.

### Provide (decorator)

```ts
Provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): (target: abstract new (...args: never[]) => HTMLElement) => void
```

Declares the providers of the elements of a class: a class (its own token, created without arguments) or `{ token, value | class | factory | existing }`, each checked against its token's type (in development a provider with no token, or without exactly one of the four, throws a `TypeError`). The last one wins for a token; a subclass has its parents' providers, then its own. Initializers among them (`provideInitializer`) run as each element connects, before the class's `connectedCallback` (a subclass overriding it calls `super.connectedCallback()`). Without decorators: `Provide([...])(MyElement)` before `customElements.define` of the class and of any subclass (a class holding initializers or waiting, already defined, throws a `TypeError`; a subclass defined before never runs them, silently: the browser reads the callbacks at `define`). Once per class, in one list, before any element of it or of a subclass is looked up: a second `@Provide`, or one applied later, throws a `TypeError`. `waitForInitializers()` in the list makes the elements connect once their initializers are over. A `factory` receives the providing element: a per-element value without a closure per element. The providers belong to the class: a `value` is evaluated once, when the class is declared, and every element gives that same value (fine for a string or a frozen configuration); a signal or a stateful object per element needs a `factory` (or a `class`), called once per providing element. Likewise a `value` given to `provideRoot` is shared by every page on the server.

```ts
@WebComponent({ selector: 'ex-shop-page', templateUrl: './shop-page.xd.component.html' })
@Provide([
  CartService,
  { token: API_URL, value: '/api/shop' },
  { token: Logger, class: ConsoleLogger },
  { token: THEME, factory: () => signal<Theme>('dark') },  // one signal per element: a value would be shared by all
  { token: Store, existing: CartService }
])
export class ShopPageComponent extends CustomElement {}
```

### Inject (decorator)

```ts
Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: InjectOptions): AccessorDecorator<Class, Value>
Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: OptionalInjectOptions): AccessorDecorator<Class, Value | undefined>
```

Injects into an accessor, looked up at its first read and kept in its storage (no other cost per element). Read it once connected (`connectedCallback`, `onInit`, the template): reading it before throws, as does a token nobody gives unless `optional` (in development the error ends with the services that led to it: `(OrderService → ApiClient → DIToken(API_URL))`). Kept until its provider disposes of it (`disposeProviders`): the next read while connected looks it up again (a light-DOM child of a provider moved by code gets the new instance; a `merge: true` array is merged again once one of its values is; a primitive a factory created stays), while a disconnected element (its `onDestroy`) still reads the disposed one. Assigning the accessor replaces the value (an element moved under other providers: `this.cart = inject(this, CartService)`).

```ts
@Inject(CartService)
public accessor cart!: CartService;

@Inject(THEME, { optional: true })
public accessor theme!: Signal<Theme> | undefined;
```

### ProvideIn (decorator)

```ts
ProvideIn(scope: 'root'): (target: new () => unknown) => void
```

With `'root'`, the root creates the class (no arguments) where no provider gives it, once per document; a provider closer to the injecting node wins. Its constructor and field initializers can call `inject()`.

### DIToken (class)

```ts
class DIToken<Value, Multi extends boolean = false> {
  constructor(description: string, options?: DITokenOptions<Value, Multi>); // { multi: true } required when Multi is true
  readonly description: string;
  readonly factory: ((document: Node) => Value) | undefined;
  readonly multi: Multi;
  toString(): string; // DIToken(<description>)
}
```

The token of a value that is not an instance of its own class: a configuration, a signal, an interface. Compared by identity. Declare it in a file of its own (`product-id.token.ts`), never in the file of a component: the component imports the children of its template, and a child importing the token back is evaluated before it exists. With `factory`, the root creates the value where nobody gives the token.

Multiple tokens have an array type and say it twice (no partial type inference): `new DIToken<readonly Validator[], true>('VALIDATORS', { multi: true })`. Each provider gives one element (typed as the element), the injection gives the frozen array of the elements of the closest node giving the token, in provider order. A non-multiple array token can also be given element by element with `multi: true` on each provider (`{ token: TAGS, value: 'news', multi: true }`), or whole (`value: ['news']`). At one node (or the root) the providers of a token give all elements or all the whole value: mixing throws a `TypeError`.

### inject (function)

```ts
inject<Value>(token: Token<Value>, options?: InjectOptions): Value   // Value | undefined with `optional`
inject<Value>(node: Node | Injector, token: Token<Value>, options?: InjectOptions): Value
```

With a token alone: only while a provider creates a value (a `factory`, the constructor or a field initializer of a class a provider creates), looking up from the providing node, its own providers included; anywhere else it throws. With a node: looks up from that connected node, as `@Inject` does; how a plain custom element injects, and how an element gets a value from an ancestor defined after it (`customElements.whenDefined(…).then(() => this.x = inject(this, X))`). The error of a missing token names the first ancestor not defined yet; when a value is found further up (the root), or the injection is optional, there is no error, and the development build warns once the ancestor is defined. `{ optional: true }` gives `Value | undefined`. With an injector out of the DOM (`createInjector`): looks up from the injector, its providers then its parents'.

### createInjector, provideOn (functions), Injector, InjectorProvidersOf (types)

```ts
createInjector<const Values extends readonly unknown[]>(providers: InjectorProvidersOf<Values>, parent: Node | Injector): Injector
provideOn(node: Node, injector: Injector | null): void
type Injector = Disposable & { readonly [INJECTOR]: true }; // opaque
type InjectorProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> };
```

Providers given at runtime, where no class declares them (a dialog, an overlay a function creates). A test replaces services with the `providers` of `createFixture` of `@xaendar/core/testing`, a list of the same type (see testing.md). `createInjector` creates an injector out of the DOM: values created the first time their token is injected, the other tokens looked up from `parent` (another injector, or a node: its ancestors and the root of its document; `document` for the root alone). `inject(injector, token)` injects from it. Initializers are refused with a `TypeError`, in production too (never connected, it would never start them). A `factory` receives the injector as its `owner` (it has `parentNode` and `ownerDocument`), and what a value injects is looked up from the injector, never from the node it is given to. One class per providers array, shared by its injectors: a literal written at each call creates a class per call (collected with its injectors), fine where calls are few (a test, a dialog opened by a click); where they are many, pass a module constant and set what changes per call on a value of the injector after creating it (`inject(injector, Store).title.set(title)`), not as a provider. An injector descending from a node not connected cannot be injected from, neither with `inject(injector, token)` nor through a connected node it is given to (`the injector given to <x-page> injects Token before being connected`). `injector[Symbol.dispose]()` (or `using` in a spec, never in the code of the browser: it fails before Firefox 141 and Safari 27.3) disposes of its values and unlinks it from every node it is given to; injected again, they are created again. `disposeProviders(injector)` disposes of the values only, keeping the links.

`provideOn(node, injector)`, before the node is connected, gives the injector to the node and the nodes below it: a lookup reaching the node reads its class's providers, then the injector, then its parents that are injectors, then goes on above the node. The chain stops at a node (the injector's own node parent is never read from below) and at the first injector a node above reads in its turn (given to an ancestor, or a parent of the one given to it): read there, once per lookup, so a component providing the same token between the two nodes wins and a `merge` holds it once. A parent injector given to a node that is no ancestor (a sibling, a node removed) is read like any other, its parents too. `self` at the node reads its class and that chain, `skipSelf` from the node passes over them all, `merge` merges each of them once. A node holds one injector (another replaces it, `null` leaves it); one injector may be given to several nodes, and a node removed or collected while holding it leaves nothing behind. `disposeProviders(node)` never disposes of the injector given to it. An application never calling `provideOn` pays nothing in its lookups.

```ts
const DIALOG_PROVIDERS = [DialogStore] as const; // module constant: one class for every dialog

const injector = createInjector(DIALOG_PROVIDERS, document);
inject(injector, DialogStore).title.set(title); // what changes per call, on a value
provideOn(dialog, injector);           // before appending it
document.body.append(dialog);          // its content injects DialogStore
// once closed
dialog.remove();
injector[Symbol.dispose]();            // disposes of the store, unlinks the dialog
```

### provideRoot (function)

```ts
provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values, 'root'>): Promise<void>
```

Gives providers to the root of every document, which comes after the nodes and before the `DIToken` factories and `@ProvideIn('root')` classes. Called once, as the application starts, before the components are defined: a second call throws until `resetRoot()` (a test resets after each test), except on the dev server, whose server rendering evaluates the entry again after a change: there it replaces the root's providers. It throws a `TypeError`, giving none of its providers, when `document` already has a value of one of their tokens (a `DIToken` factory or a `@ProvideIn('root')` class created it for an element connected before, as a library component): the document would keep it for good. Then the root of `document` starts: its initializers run at once; the promise settles once they are over (async ones included), rejected with what one throws or rejects with: `await provideRoot([...])` before importing the components that need them. Without `document` (server) it fulfills at once. On the server each page has its own root, started (initializers awaited) before the page renders: root values are never shared by concurrent renders.

### provideInitializer (function)

```ts
provideInitializer(initializer: (owner: Node) => unknown): InitializerProvider
```

A callback set among the providers of a class (`@Provide`) or of the root (`provideRoot`) to set up what they create. Not a provider: no token, no value, kept apart from the providers. It can call `inject()` as a factory does, only before its first `await`, and receives the providing node (the document at the root). Initializers start with their injector, whether anything is injected or not, never from a lookup: an element's as it connects, before its class's `connectedCallback` (on the server as it enters its page's tree, before `onInit`); the root's when `provideRoot` is called (browser `document`), else before the first element of another document, and before each server page renders. In list order (parent classes' first), once: a moved element does not restart; after `disposeProviders(node)`, or removed with some waiting (for an async one or an injector above), the next connection restarts it from the first; one moved while waiting for an injector above waits for the ones above its new place. An async one (returning a promise) is awaited before the next. An injector starts once the ones above it are over, root included (below a server-rendered component not defined yet: once it is defined and started; never below one `ssr.staticComponents` leaves out of the browser, unless it declares `ssr: { static: false }`); only initializers wait, never rendering: a component needing a set-up service reads a signal of it (e.g. `initialized`), or its class asks for `waitForInitializers()`. One that throws or rejects stops the following ones and the injectors below never start: a throw goes to the connection or the page rendering, a rejection to `provideRoot`'s promise (root) or is reported as unhandled (element; written with `console.error` on the server, where it would end Node). Await `provideRoot` before importing the components.

```ts
@Provide([CartService, provideInitializer(() => inject(CartService).restore())])
export class ShopPageComponent extends CustomElement {}
```

### provideRootInitializer (function)

```ts
provideRootInitializer(initializer: (owner: Node) => unknown): InitializerProvider<'root'>
```

An initializer of the root, called as the ones of `provideInitializer`: accepted by `provideRoot`, refused by `@Provide` (type error). Use it for the root: an application whose only initializers are of the root leaves out of its bundle the code starting the injectors of the elements.

```ts
await provideRoot([
  RouterService,
  I18nService,
  provideRootInitializer(() => inject(RouterService).listen()),
  provideRootInitializer(async () => {
    const i18n = inject(I18nService); // before the first await
    await i18n.load(navigator.language);
  })
]);
await import('./app/app.xd.component');
```

### waitForInitializers (function)

```ts
waitForInitializers(): InitializerProvider<'class'>
```

In the list of `@Provide` (anywhere in it, once; subclasses inherit it; a class without initializers can ask for it, to wait for the ones above): the element connects once its initializers and the ones above it (root included) are over: its `connectedCallback`, so a Xaendar component's `onInit` and render (and the components its template creates), run then; never when one fails (error reported); removed meanwhile, neither connected nor disconnected, and what its providers created is disposed of (unless only moved); a subclass declaring its own `connectedCallback`/`disconnectedCallback` needs `@Provide` too (`@Provide([])` at least) so that they wait as well, else its connection throws a `TypeError`; its light DOM components render on their own. On the server the component renders then (an async part of the output); a failure fails the page (no `@try` catches it). Use it when the component's code needs the services set up, instead of flags.

```ts
@Provide([SettingsService, provideInitializer(() => inject(SettingsService).load()), waitForInitializers()])
export class SettingsPageComponent extends CustomElement {}
```

### resetRoot (function)

```ts
resetRoot(): void
```

Removes the root's providers and forgets its values (not disposed of) and which roots started; pending root initializers stop: between specs.

### disposeProviders (function)

```ts
disposeProviders(node: Node | Injector): void
```

Calls `[Symbol.dispose]()` on what the node's classes and factories created (not on `value` or `existing` ones), so the next injection creates them again, and an `@Inject` accessor holding one looks it up again at its next read while connected; for a document, its root's values too. A node's values are disposed of from the last provider of its list to the first (list a provider after the ones it injects); an `existing` provider keeps nothing and gives what its token gives now. It ends the node's injector: pending initializers stop, and the next connection calls them again. Nothing is disposed of automatically in the browser, since a disconnected element may be moved (except an element removed while it waits with `waitForInitializers()`): a Xaendar component calls it in `onDestroy`. On the server `renderToString()` calls it for each component and the page's document once the page is written or failed. Errors are thrown after every value is disposed of (`AggregateError` for several).

### Token, Provider, ProvidersOf (types)

```ts
type Token<Value> = DIToken<Value> | (abstract new (...args: never[]) => Value);
type Provider<Value = unknown> = (new () => Value) | ValueProvider<Value> | ClassProvider<Value> | FactoryProvider<Value> | ExistingProvider<Value>;
type ProvidersOf<Values extends readonly unknown[], Place extends 'class' | 'root' = 'class'> = { readonly [Index in keyof Values]: Provider<Values[Index]> | InitializerProvider<Place> };
// Made by provideInitializer (both), provideRootInitializer ('root') and waitForInitializers ('class') only: an object written by hand is refused
type InitializerProvider<Place extends 'class' | 'root' = 'class' | 'root'> = { readonly initializer: (owner: Node) => unknown };
```

`ProvidersOf` infers each provider's value type from its token only (`NoInfer` elsewhere): a `value`, `class`, `factory` or `existing` of another type is a type error on that provider.

### ValueProvider, ClassProvider, FactoryProvider, ExistingProvider (types)

```ts
type ValueProvider<Value> = { readonly token: Token<Value>; readonly value: NoInfer<Value> };
type ClassProvider<Value> = { readonly token: Token<Value>; readonly class: new () => NoInfer<Value> };
type FactoryProvider<Value> = { readonly token: Token<Value>; readonly factory: (owner: Node) => NoInfer<Value> };
type ExistingProvider<Value> = { readonly token: Token<Value>; readonly existing: Token<NoInfer<Value>> };
```

A `factory` receives the providing node: the element, the document at the root, the injector for a provider of `createInjector`.

`existing` looks the other token up from the providing node: the same instance under two tokens; two tokens existing on each other throw a circular dependency.

### InjectOptions, OptionalInjectOptions, MergeInjectOptions (types)

```ts
type InjectOptions = { readonly optional?: boolean; readonly self?: boolean; readonly skipSelf?: boolean; readonly merge?: boolean };
type OptionalInjectOptions = InjectOptions & { readonly merge?: false }; // optional true, or a condition: Value | undefined
type MergeInjectOptions = InjectOptions & { readonly merge: true };
```

`self`: only the node the search starts from (no ancestors, no root). `skipSelf`: start from the parent, passing over the node's own providers; with `self`, only the parent. `merge: true` (array tokens only, typed by `MergeInjectOptions`): concatenates the value of every level (nodes, then root; farthest first, arrays element by element), always an array, `[]` when nobody gives the token, never throwing: `@Inject(ACTIONS, { merge: true }) accessor actions!: readonly Action[]`.

### DITokenOptions (type)

```ts
type DITokenOptions<Value, Multi extends boolean = false> = { readonly factory?: (document: Node) => Value } & (Multi extends true ? { readonly multi: true } : { readonly multi?: false });
```
