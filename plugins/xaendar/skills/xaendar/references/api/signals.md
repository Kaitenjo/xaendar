# Signals

## `@xaendar/reactivity`

`signal`, `computed`, `writableComputed`, `effect`, `watch`, `untracked`, `resource`, `until`, `debounced`, `throttled`, the `from…` functions, `EffectOptions` and their types (`Signal`, `ReadonlySignal`, `Computed`, `WritableComputed`, `Resource…`) come from `@xaendar/reactivity`, with the components of Xaendar and without. The types of inputs, models and queries (`InputSignal`, `ModelSignal`, `QuerySignal`, `QueryOptions`…) come from `@xaendar/core`; `@xaendar/core/signals` does not exist any more. Without components (a page without a framework, a custom element written by hand, a package for any framework): `npm install @xaendar/reactivity @xaendar/signals`, `loadSignals()` once before the first signal (a module creating one as it is imported, a store or `@xaendar/i18n`, is loaded after it with `await import()`), keep what `effect()` returns and call it in `disconnectedCallback`, dispose of a resource with `[Symbol.dispose]()`. Keep every `@xaendar/*` package at one version, two copies do not work together. `@xaendar/di`, `@xaendar/router`, `@xaendar/http` and `@xaendar/i18n` need no components either.

### signal (function)

```ts
signal<T>(value: T, { equals? }?): Signal<T>
```

A writable signal: read it by calling it, write it with set or update. `JSON.stringify` writes the value of every signal it finds, inputs, models, queries and resources included, reading them as a call does (an effect storing `JSON.stringify(store)` follows them all; one holding `undefined` is left out); `structuredClone` and `postMessage` throw on a signal. `length` and `name` of a signal not called are a type error (`items().length`, never `items.length`), as on every signal: inputs, queries, resources.

### computed (function)

```ts
computed<T>(fn: () => T, { equals? }?): Computed<T>
```

A signal derived from others, evaluated lazily and cached until a dependency changes.

### writableComputed (function)

```ts
writableComputed<T>(fn: (previous: T | undefined) => T, { equals? }?): WritableComputed<T>
```

A computed signal that can also be set (Angular's `linkedSignal`): the value set is read until a signal `fn` reads changes (a resource or a `debounced` too, a resource also when it starts loading again: read it through `computed(() => user()?.name)` to keep the value set until the name is another), then `fn` runs again, receiving the previous value (set or derived, `undefined` at first) to keep a choice while still valid. Two signals instead of one, three once set: only where the value is set.

### effect (function)

```ts
effect(fn: () => void, { onBeforeRun?, onAfterRun?, onCleanup? }?): () => void
```

Runs a function now, and again in a microtask after the signals it read change. Returns the function disposing it. It has no owner: keep that function and call it when the signals need no longer be observed (only an effect meant to live as long as the application does without). It is for code outside components and directives; in them always `this.effect()`, which their destruction stops: the rule `require-owner` of `@xaendar/eslint-plugin` reports this one there, even when it is disposed by hand. On the server it creates nothing, in a component or in a module (`fn` does not run, the disposer does nothing). An effect is not run again by its own writes; two effects writing each the signal the other reads, always a new value, never stop: `Effects never settle` is reported once, with their functions, and the page answers between one part of their runs and the next. A circle through an `await` is not reported. Never create an effect, a `watch` or a `resource` in the run of an effect: each run adds one that nothing stops, and a warning tells it in development. Read the signals in one effect, or create the inner one in a `watch` giving what stops it to `onCleanup`.

The queued effects run together in one microtask, in creation order: one created in `onInit` runs before the bindings of the template and finds the page as it was. To read the page updated (scroll a chat to its end, measure), do it in a `queueMicrotask` inside the effect, the signals it depends on read outside of it.

### untracked (function)

```ts
untracked<T>(fn: () => T): T
```

Runs a function without tracking the signals it reads.

### resource (function)

```ts
resource<V, P>(params: () => P | undefined, loader: ({ params, abortSignal, reloading }) => V | PromiseLike<V>, { owner, defaultValue?, keepValue?, equals?, key?, stream? }): Resource<V | undefined>
// with defaultValue: Resource<V>
```

An asynchronous value read as a signal (Angular's `resource`). `params` runs tracked: each new value calls `loader` untracked with it and an `AbortSignal`, aborting the previous run; what an aborted or superseded run gives is dropped. `undefined` params load nothing (`idle`). A loader returning a value at once resolves at once, no `loading`. `owner: this` (a component or directive, in a field initializer) runs it through `this.effect`: loads once connected, inputs set, before `onInit`; aborted and disposed when destroyed; suspended, it keeps loading. `owner` is required: `null`, which loads at once and lives until `[Symbol.dispose]()`, is for a resource living as long as the application (a store module), never in a component or a directive. On the server (`@xaendar/ssr`) the resource of a component starts with it, before `onInit`, the component written once its first run settled; one whose params read another resource of the component (`() => this.user()?.id`) starts when that one settles and is waited for too, as one whose params `onInit` gives; `key` (a string or `params => string | undefined`, naming the data; `undefined`, read by the server once the params are loaded, transfers nothing for them) writes the value, or the error's message, into the page, and the browser's first run under that key takes it without calling the loader while its component hydrates the server's HTML (a component created in the browser loads its own; no params comparison: one key per data, a key given with other values on a page is not transferred); with `owner: null`, or owned by a directive, it stays `idle` there. `stream: true` (with a `key`) lets a page of `renderToStream()` leave without it: its `@await` shows `@loading`, then the content the page brings, the browser's loader never called unless the page ends without the value; every other rendering waits ([../ssr.md](../ssr.md), Streaming). `keepValue: true` keeps the value while new params load (`reloading`: the content of an `@await` stays), for the pages of a list or the results of a search, never for a page about one thing (it would show one user under the name of another); new params which fail, or `undefined` ones, go back to the default value. `equals` compares params (default `Object.is`): equal params never load again by themselves, an error included (retried by `reload()` or other params). The loader context holds no value (so the type of `V` comes from the loader): during a `reload()` the resource keeps its value, which the loader may read from it; for new params it holds the default one (the one before with `keepValue`). A run interrupted without a result (owner destroyed, `[Symbol.dispose]()`) gives back the status before it (`idle` for new params). The getter shares a prototype, one `Signal.State` per resource: a binding reading the value reruns when the status changes too (the DOM is written only when the text differs).

### Resource, ReadonlyResource (type)

```ts
interface ReadonlyResource<V> { (): V; get(): V; status(): ResourceStatus; error(): unknown; isLoading(): boolean; hasValue(): this is ReadonlyResource<Exclude<V, undefined>> & { hasValue(): true } }
interface Resource<V> extends ReadonlyResource<V> { reload(): boolean; set(value: V): void; update(fn: (value: V) => V): void; asReadonly(): ReadonlyResource<V>; [Symbol.dispose](): void }
ResourceStatus = 'idle' | 'loading' | 'reloading' | 'resolved' | 'error' | 'local'
```

`loading` resets the value to the default; `reloading` (`reload()`, or new params with `keepValue`) keeps the one loaded or set, and is `loading` while no load has succeeded; `error` keeps the last value, the error in `error()`; `local` after `set`/`update` (an optimistic update, aborting the run). `reload()` returns `false` when idle, not started (owner not connected), disposed or after params threw. `asReadonly()` returns the same resource typed read-only. Recognized as signal members by the template compiler (`resource`, `Resource`, `ReadonlyResource`), so `@if (user())` narrows; `hasValue()` narrows in code and in `@if`, the `@else` keeping the resource (`user.status()`, `user.error()`). Also `ResourceLoader`, `ResourceLoaderContext` (`params`, `abortSignal`, `reloading`: `true` for a `reload()` alone, whose loader goes past a cache; never for new params, with `keepValue` too), `ResourceOptions`, `EffectOwner` (`{ effect(fn, options?) }`, the owner of a `resource` or a `watch`). Types of the functions above: `WatchCallback`, `WatchOptions`, `WatchedValues`, `UntilOptions`, `SourceOptions`, `IterableContext`, `ObservableLike`, `ObservedValue`, `EventName`, `EventOf`.

### watch (function)

```ts
watch<T>(source: () => T, callback: (value: T, previous: T, onCleanup: (fn: () => void) => void) => void, { owner, immediate?, equals? }): () => void
watch([a, b], ([a, b], [previousA, previousB], onCleanup) => …, options): () => void
```

An effect with explicit sources: only the source is tracked, the callback reads any signal without depending on it. It runs in a microtask after a change (not when the value is back to the previous one), with the first value too when `immediate: true` (`previous` is then `T | undefined`). `onCleanup` runs before the next call and when the watch stops. `owner` is required: `this` in a component or directive, `null` in a module (it lives until what it returns is called). Nothing on the server. To derive a state use `computed`, not a `watch` writing a signal.

### until (function)

```ts
until<T>(source: ReadonlyResource<T>, { abortSignal? }?): Promise<T>
until<T>(source: () => T, { abortSignal? }?): Promise<Exclude<T, false | 0 | 0n | '' | null | undefined>>
```

A promise of a value to come, for code going on once (a guard, a save), never for a template (`@await`). Of a signal or a function reading signals: the first truthy value, the one there already included; rejects with what it throws. Of a resource: the value its load ends with, whatever it is (`[]`, `undefined`), a `reload()` and new params waited for, even the ones changed on the line before; rejects with its `error()`, and at once for a resource that never loads (disposed, or `owner: null` on the server). No owner: it stops following the source once settled. `abortSignal` rejects with its `reason`: pass the `signal` of a guard. `!!await until(user, { abortSignal: signal }) || '/login'` with `user` a resource (on a plain signal the wait never ends for a guest); on the server decide from `request`.

### debounced, throttled (function)

```ts
debounced<T>(source: () => T, delay: number): Computed<T>
throttled<T>(source: () => T, interval: number): Computed<T>
```

A signal following another one (or a function reading signals) once it has not changed for `delay` ms, or at most once per `interval` ms (first change at once, last one never lost). A search: `resource(() => this._query() || undefined, …)` with `_query = debounced(this.text, 300)`.

### fromEvent, fromObservable, fromAsyncIterable, fromExternal (function)

```ts
fromEvent(target | () => target, type | types[], read?: () => T): Computed<T> // without read: the last event, undefined at first
fromObservable(source | () => source | undefined, { initial? }?): Computed<T | Initial> // RxJS or native Observable, no dependency
fromAsyncIterable(({ abortSignal }) => AsyncIterable<T> | undefined, { initial? }?): Computed<T | Initial>
fromExternal(subscribe: (changed: () => void) => (() => void) | void, read: () => T): Computed<T> // stores of other libraries, ResizeObserver…
```

These and `debounced`/`throttled` follow their source only while something live reads them (a binding of a component in the page, an effect), from a microtask after the first read: no `owner`, no unsubscribing, nothing on the server. Unread, `read` functions give the current value, `debounced`/`throttled` the one of their source, the others the last one received. `source` functions are tracked (an async generator given as the source, up to its first `await` or `yield`): another observable or iteration when a signal they read changes, the previous one closed and the signal back to `initial` until the new one gives a value. Reading throws the source's error until another value comes; a `@try` in the template does not catch it (first render only, these start after it): read the signal in a `computed` with a `try`/`catch` and show its outcome, `computed(() => { try { return { price: price() }; } catch (error) { return { error }; } })`. `fromEvent` is for what the template does not have (window, document, a `WebSocket`, a `MediaQueryList`): an event of an element of the template is bound there, `(scroll)="onScroll($event)"`. Pass `() => window` (never called on the server) and guard what `read` uses, which does run there: `fromEvent(() => window, 'resize', () => globalThis.innerWidth ?? 0)`. `read` must return another value after a change: an object mutated in place tells nobody. To RxJS: `new Observable(s => watch(sig, v => s.next(v), { owner: null, immediate: true }))`. For one asynchronous value use `resource`.

### Signal (type)

```ts
Signal<T> = { (): T; get(): T; set(value: T): void; update(fn: (prev: T) => T): void; asReadonly(): ReadonlySignal<T> }
```

The type returned by signal(). Annotating a member with it makes the attributes reading the member reactive. `update` reads the current value untracked. `asReadonly()` returns the same signal typed as `ReadonlySignal` (no `set`, no `update`): no copy and no run-time check, the protection is the type-check's; keep the writable one private (`public readonly count = this._count.asReadonly()`). It is a function, not a `Signal.State`: never pass it to `Signal.subtle` APIs or a `Watcher`.

### ReadonlySignal (type)

```ts
ReadonlySignal<T> = { (): T; get(): T }
```

What `signal.asReadonly()` returns: a view of a writable signal without `set` and `update` (not derived, unlike Computed). Recognized as a signal member by the template compiler.

### Computed (type)

```ts
Computed<T> = { (): T; get(): T }
```

The type returned by computed(). A thrown error is cached like a value until a dependency changes.

### WritableComputed (type)

```ts
WritableComputed<T> = Computed<T> & { set(value: T): void; update(fn: (previous: T) => T): void; asReadonly(): Computed<T> }
```

The type returned by `writableComputed(fn)`. The first `set` runs `fn` to know the signals it reads; while the value set is read, an error of `fn` is hidden. Recognized as a signal member by the template compiler.

### InputSignal (type)

```ts
InputSignal<T, In = T> = { (): T; get(): T } // In: the type it accepts from outside, before its transform
Aliased<InputSignal<T>, 'alias'> // an input declaring an alias, bound by it
```

The type of an input: read-only for the component, set by the bindings of the parent.

### ModelSignal (type)

```ts
ModelSignal<T> = InputSignal<T> & { set(value: T): void; update(fn: (previous: T) => T): void }
Aliased<ModelSignal<T>, 'alias'> // a model declaring an alias, bound by it, its event named aliasChange
```

The type of a model: an input the class writes, dispatching its change event. Assignable where a `Signal<T>` is expected, so a component can pass its own model to a child: `[(value)]="value"`.

### QuerySignal (type)

```ts
QuerySignal<T> = { (): T; get(): T }
```

The type of a query: a read-only signal updated a microtask after the DOM changes.

### EffectOptions (type)

```ts
{ onBeforeRun?: () => void; onAfterRun?: () => void; onCleanup?: () => void }
```

Hooks of an effect. An error of `onBeforeRun` is reported in a microtask and the function runs all the same. onCleanup runs once, when the effect is disposed: not at the suspension of a component removed with the DOM APIs, so stop a timer in `onDisconnect`.

### InputSignalOptions (type)

```ts
SignalOptions<T> & { transform?: (value: In) => T }
```

The options of @Property, together with alias.

### QueryTarget, QueryElement, QueryContentOptions (type)

```ts
QueryTarget = string | Constructor<HTMLElement> | Constructor<CustomDirective>; QueryOptions = { read?: QueryRead }; QueryRead = 'element' | Constructor<CustomDirective>; QueryContentOptions = { descendants?: boolean }
```

The target of a query, the element type it resolves to, and the options of the content queries.

## `@xaendar/signals` (the polyfill)

### loadSignals (function)

```ts
loadSignals({ devMode?: boolean }?): void
```

Installs the global Signal polyfill. It must run before the first signal is created, by a store or `@xaendar/i18n` as it is imported, or by a component already in the page as its class is defined (importing @xaendar/core creates none): call it in the entry point, then load the application with a dynamic import. `devMode` logs the errors thrown by the callbacks and the invalid state transitions; a build for production (`xd build`) holds none of its code, so there it does nothing.

### SignalOptions (type)

```ts
{ equals?: SignalEqual<T>; watched?: (this: Signal.State<T>) => void; unwatched?: (this: Signal.State<T>) => void }
```

The options of signal() and of Signal.State. computed() only uses equals. Each function is called with the `Signal.State` (`equals` of a computed: the `Signal.Computed`) as `this`, given to a method, not to an arrow function.

### SignalEqual, ExtractSignalType (type)

```ts
SignalEqual<T> = (this: Signal.State<T> | Signal.Computed<T>, a: T, b: T) => boolean; ExtractSignalType<Signal.State<T>> = T
```

The type of an equality function, and the type of the value of a signal of any kind (`signal()`, `computed()`, an input, a model, `Signal.State`, `Signal.Computed`).

### Signal.State, Signal.Computed (global)

```ts
new Signal.State(value, options?); new Signal.Computed(fn, options?)
```

The classes of the TC39 proposal, installed globally by loadSignals. signal() and computed() wrap them.

### Signal.subtle (global)

```ts
Watcher, watched, unwatched, untrack, currentComputed, introspectSources, introspectSinks, hasSources, hasSinks
```

The low-level API of the proposal: watchers, introspection, and the symbols naming the options `watched` and `unwatched` of a `Signal.State`, which takes the plain names too. It works on `Signal.State` / `Signal.Computed` nodes only, not on the functions returned by `signal()` and `computed()`.
