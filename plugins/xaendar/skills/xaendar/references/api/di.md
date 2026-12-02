# Dependency injection

## `@xaendar/di`

Dependency injection for any custom element, Xaendar or not: providers declared by an element give their values to the element and to the nodes below it, its shadow root included; the root gives the values no element gives, once per document. A value that changes is a signal the provider gives: the injector never pushes values. No dependency on `@xaendar/core`.

The lookup goes from the node up through `parentNode` and from a shadow root to its host, then to the root: an element written in the light DOM of a component finds the providers of the component, not the ones around the slot showing it. Values are created the first time their token is injected, once per providing element; an element keeps nothing until then. On the server, `renderToString` gives the components the same tree, and the native elements whose directives it applies (a directive injects with `inject(this.element, token)` in `onInit`), and each page a root of its own.

### Provide (decorator)

```ts
Provide<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): (target: abstract new (...args: never[]) => Node) => void
```

Declares the providers of the elements of a class: a class (its own token, created without arguments) or `{ token, value | class | factory | existing }`, each checked against its token's type. The last one wins for a token; a subclass has its parents' providers, then its own. Without decorators: `Provide([...])(MyElement)`. A `factory` receives the providing element: a per-element value without a closure per element.

```ts
@WebComponent({ selector: 'ex-shop-page', templateUrl: './shop-page.xd.component.html' })
@Provide([
  CartService,
  { token: API_URL, value: '/api/shop' },
  { token: Logger, class: ConsoleLogger },
  { token: THEME, factory: () => signal<Theme>('dark') },
  { token: Store, existing: CartService }
])
export class ShopPageComponent extends CustomElement {}
```

### Inject (decorator)

```ts
Inject<Value, Class extends Node = Node>(token: Token<Value>, options: OptionalInjectOptions): AccessorDecorator<Class, Value | undefined>
Inject<Value, Class extends Node = Node>(token: Token<Value>, options?: InjectOptions): AccessorDecorator<Class, Value>
```

Injects into an accessor, looked up at its first read and kept in its storage (no other cost per element). Read it once connected (`connectedCallback`, `onInit`, the template): reading it before throws, as does a token nobody gives unless `optional`. Assigning the accessor replaces the value (an element moved under other providers: `this.cart = inject(this, CartService)`).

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

The token of a value that is not an instance of its own class: a configuration, a signal, an interface. Compared by identity. With `factory`, the root creates the value where nobody gives the token.

Multiple tokens have an array type and say it twice (no partial type inference): `new DIToken<readonly Validator[], true>('VALIDATORS', { multi: true })`. Each provider gives one element (typed as the element), the injection gives the frozen array of the elements of the closest node giving the token, in provider order. A non-multiple array token can also be given element by element with `multi: true` on each provider (`{ token: TAGS, value: 'news', multi: true }`), or whole (`value: ['news']`). At one node (or the root) the providers of a token give all elements or all the whole value: mixing throws a `TypeError`.

### inject (function)

```ts
inject<Value>(token: Token<Value>, options?: InjectOptions): Value
inject<Value>(node: Node, token: Token<Value>, options?: InjectOptions): Value
```

With a token alone: only while a provider creates a value (a `factory`, the constructor or a field initializer of a class a provider creates), looking up from the providing node, its own providers included; anywhere else it throws. With a node: looks up from that connected node, as `@Inject` does; how a plain custom element injects, and how an element gets a value from an ancestor defined after it (`customElements.whenDefined(…).then(() => this.x = inject(this, X))`). The error of a missing token names the first ancestor not defined yet. `{ optional: true }` gives `Value | undefined`.

### provide (function)

```ts
provide<const Values extends readonly unknown[]>(node: Node, providers: ProvidersOf<Values>): void
```

Gives providers to a node, after the ones of its class; the values it already created are kept. For a part of a page made of plain elements (`provide(document.body, [...])`).

### provideRoot (function)

```ts
provideRoot<const Values extends readonly unknown[]>(providers: ProvidersOf<Values>): void
```

Gives providers to the root of every document, which comes after the nodes and before the `DIToken` factories and `@ProvideIn('root')` classes. Call it as the application starts, before injecting. On the server each page has its own root: root values are never shared by concurrent renders.

### provideInitializer (function)

```ts
provideInitializer(initializer: (owner: Node) => void): InitializerProvider // { readonly initializer: (owner: Node) => void }
```

A callback set among the providers of a class (`@Provide`), a node (`provide`) or the root (`provideRoot`) to set up what they create. Not a provider: no token, no value, kept apart from the providers. It can call `inject()` as a factory does, only before its first `await`, and receives the providing node (the document at the root). The initializers of a node run the first time a lookup looks at its providers, whatever the token, before it goes on; the root's once per document, the first time a lookup reaches it. In list order (parent classes' first), each one once and never again: not from their own lookups, not after `disposeProviders`, not after throwing (the error goes to the lookup; the following ones run at the next lookup). Ones given later run at the next lookup. Synchronous: the return value is ignored (a promise is not awaited). Nothing runs while nobody injects.

```ts
provideRoot([
  RouterService,
  provideInitializer(() => inject(RouterService).listen())
]);

@Provide([CartService, provideInitializer(() => inject(CartService).restore())])
export class ShopPageComponent extends CustomElement {}
```

### resetRoot (function)

```ts
resetRoot(): void
```

Removes the root's providers and forgets its values (not disposed of): between specs.

### disposeProviders (function)

```ts
disposeProviders(node: Node): void
```

Calls `[Symbol.dispose]()` on what the node's classes and factories created (not on `value` or `existing` ones), so the next injection creates them again; for a document, its root's values too. Nothing is disposed of automatically, since a disconnected element may be moved: a Xaendar component calls it in `onDestroy`. Errors are thrown after every value is disposed of (`AggregateError` for several).

### Token, Provider, ProvidersOf (types)

```ts
type Token<Value> = DIToken<Value> | (abstract new (...args: never[]) => Value);
type Provider<Value = unknown> = (new () => Value) | ValueProvider<Value> | ClassProvider<Value> | FactoryProvider<Value> | ExistingProvider<Value>;
type ProvidersOf<Values extends readonly unknown[]> = { readonly [Index in keyof Values]: Provider<Values[Index]> | InitializerProvider };
```

`ProvidersOf` infers each provider's value type from its token only (`NoInfer` elsewhere): a `value`, `class`, `factory` or `existing` of another type is a type error on that provider.

### ValueProvider, ClassProvider, FactoryProvider, ExistingProvider (types)

```ts
type ValueProvider<Value> = { readonly token: Token<Value>; readonly value: NoInfer<Value> };
type ClassProvider<Value> = { readonly token: Token<Value>; readonly class: new () => NoInfer<Value> };
type FactoryProvider<Value> = { readonly token: Token<Value>; readonly factory: (owner: Node) => NoInfer<Value> };
type ExistingProvider<Value> = { readonly token: Token<Value>; readonly existing: Token<NoInfer<Value>> };
```

`existing` looks the other token up from the providing node: the same instance under two tokens; two tokens existing on each other throw a circular dependency.

### InjectOptions, OptionalInjectOptions, MergeInjectOptions (types)

```ts
type InjectOptions = { readonly optional?: boolean; readonly self?: boolean; readonly skipSelf?: boolean; readonly merge?: boolean };
type OptionalInjectOptions = InjectOptions & { readonly optional: true; readonly merge?: false };
type MergeInjectOptions = InjectOptions & { readonly merge: true };
```

`self`: only the node the search starts from (no ancestors, no root). `skipSelf`: start from the parent, passing over the node's own providers; with `self`, only the parent. `merge: true` (array tokens only, typed by `MergeInjectOptions`): concatenates the value of every level (nodes, then root; farthest first, arrays element by element), always an array, `[]` when nobody gives the token, never throwing: `@Inject(ACTIONS, { merge: true }) accessor actions!: readonly Action[]`.

### DITokenOptions (type)

```ts
type DITokenOptions<Value, Multi extends boolean = false> = { readonly factory?: (document: Node) => Value } & (Multi extends true ? { readonly multi: true } : { readonly multi?: false });
```
