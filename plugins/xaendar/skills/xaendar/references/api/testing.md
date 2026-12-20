# `@xaendar/core/testing`

Helpers for specs: mounting a component (`createFixture`), waiting for its updates (`whenStable`), and driving its `@defer` blocks.

Importing it makes the `@defer` blocks rendered from then on findable by the specs, and `whenStable` wait for the resources loading from then on. How to run and write the specs (`xd test`, services, `httpResource` faked with an interceptor, routes) is in the `test` skill.

### createFixture (function)

```ts
createFixture<Component extends CustomElement, const Directives extends readonly CustomDirective[] = []>(component: Constructor<Component>, options?: FixtureOptions<Component, Directives>): ComponentFixture<Component>
```

Mounts the component as a parent template would, through `createComponent`: `inputs` (values, not getters) are bound to signals and set before the mount, so `onInit` reads them; `events` listeners (a `vi.fn()`) receive what it dispatches. Appended to `target`, else to a `<div>` of its own in `document.body`, removed with it. The first render is synchronous; after a change `await fixture.whenStable()`. A required input left out throws, as in `createComponent`.

### FixtureOptions (type)

```ts
FixtureOptions<Component, Directives> = Pick<CreateComponentOptions<Component, Directives>, 'directives' | 'scope' | 'content'> & {
  target?: Element;                  // stays once destroyed (fakes of services: provideRoot of @xaendar/di, resetRoot after each test)
  inputs?: FixtureInputs<Component>; // by binding name (alias); only these can change later through setInputs
  events?: ExposableBindings<BindableEvents<Component>, ExposedEventListener>; // outputs, model change events, native events
}
```

### FixtureInputs (type)

The values of the inputs by binding name, each with the type it accepts from outside (its `transform`'s); exposed inputs of host directives take any value.

### ComponentFixture (class)

```ts
class ComponentFixture<Component extends CustomElement> {
  readonly element: Component;
  query<Found extends Element = Element>(selector: string): Found | null;  // tag selectors typed as querySelector
  queryAll<Found extends Element = Element>(selector: string): Found[];
  setInputs(values: FixtureInputs<Component>): void;  // throws for an input not given to createFixture
  whenStable(options?: WhenStableOptions): Promise<void>;
  destroy(): void;                                     // idempotent; also [Symbol.dispose] for `using`
}
```

`query`/`queryAll` search the shadow root (the children when the component has no template), not nested shadow roots.

### destroyFixtures (function)

```ts
destroyFixtures(): void
```

Destroys every fixture not destroyed yet: call it in `afterEach`. One throwing does not stop the others; the first error is thrown at the end.

### whenStable (function)

```ts
whenStable(options?: { resources?: boolean }): Promise<void>   // WhenStableOptions
```

Resolves in a task of its own, once the effects, template updates and queries (all microtasks) ran, then waits for the `resource()`s loading and what their values update in turn, until none loads (a run superseded or aborted is not waited for; a loader that never settles keeps it waiting, in the next tests of the file too, until its component is destroyed or the resource disposed: a component removed with the DOM APIs keeps loading); fake timers do not stop it, but a loader waiting for a faked timer settles only once the clock moves (`{ resources: false }` with `vi.advanceTimersByTimeAsync()`). `{ resources: false }` waits only for the effects, to read the state a resource shows while it loads. Does not wait for modules loading (`@defer` content): use `vi.waitFor`.

### getDeferBlocks (function)

```ts
getDeferBlocks(host: Element): DeferBlockFixture[]
```

The `@defer` blocks of the template of the component of `host`, in render order, wherever they render: its shadow root, an element `@@portal` moved, another component rendering one of its templates (nested ones once rendered, destroyed ones left out).

### setDeferBlockBehavior (function)

```ts
setDeferBlockBehavior(value: 'playthrough' | 'manual'): void
```

For the blocks rendered after the call: `'playthrough'` (default) as in the browser; `'manual'` never arms their triggers, `when` or `prefetch`, the spec shows each part with `render`. Set `'playthrough'` again in `afterEach`.

### DeferBlockFixture (type)

```ts
DeferBlockFixture = { readonly state: DeferBlockState; render(state: DeferBlockState, error?: unknown): Promise<void> }
```

`state` is the part shown. `render` shows a part at once, stopping the triggers and the times: `'complete'` awaits the modules of the content, `'error'` passes the error to the `@error`; it rejects when the block declares no such part or is destroyed (its component removed), and shows nothing when the block is destroyed while the modules load.

### DeferBlockState (type)

```ts
DeferBlockState = 'placeholder' | 'loading' | 'complete' | 'error'
```

### DeferBlockBehavior (type)

```ts
DeferBlockBehavior = 'playthrough' | 'manual'
```
