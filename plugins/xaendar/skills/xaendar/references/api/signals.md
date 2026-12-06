# Signals

## `@xaendar/core/signals`

### signal (function)

```ts
signal<T>(value: T, { equals? }?): Signal<T>
```

A writable signal: read it by calling it, write it with set or update.

### computed (function)

```ts
computed<T>(fn: () => T, { equals? }?): Computed<T>
computed<T>(fn: (previous: T | undefined) => T, { equals?, writable: true }): WritableComputed<T>
```

A signal derived from others, evaluated lazily and cached until a dependency changes. With `writable: true` it can also be set (Angular's `linkedSignal`): the value set is read until a signal `fn` read when it was set holds another value (`Object.is`), then `fn` runs again, receiving the previous value (set or derived, `undefined` at first) to keep a choice while still valid. Three signals instead of one: only where the value is set.

### effect (function)

```ts
effect(fn: () => void, { onBeforeRun?, onAfterRun?, onCleanup? }?): () => void
```

Runs a function now, and again in a microtask after the signals it read change. Returns the function disposing it. On the server, while `renderToString` runs the code of the components, it creates nothing (`fn` does not run, the disposer does nothing).

### untracked (function)

```ts
untracked<T>(fn: () => T): T
```

Runs a function without tracking the signals it reads.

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

The type returned by `computed(fn, { writable: true })`. `set` runs `fn` first to know the signals it reads; while the value set is read, an error of `fn` is hidden. Recognized as a signal member by the template compiler.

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

Hooks of an effect. onCleanup runs once, when the effect is disposed.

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

Installs the global Signal polyfill. It must run before @xaendar/core is loaded: call it in the entry point, then load the application with a dynamic import.

### SignalOptions (type)

```ts
{ equals?: SignalEqual<T>; watched?: () => void; unwatched?: () => void }
```

The options of signal() and of Signal.State. computed() only uses equals.

### SignalEqual, ExtractSignalType (type)

```ts
SignalEqual<T> = (a, b) => boolean; ExtractSignalType<Signal.State<T>> = T
```

The type of an equality function, and the type of the value of a signal.

### Signal.State, Signal.Computed (global)

```ts
new Signal.State(value, options?); new Signal.Computed(fn, options?)
```

The classes of the TC39 proposal, installed globally by loadSignals. signal() and computed() wrap them.

### Signal.subtle (global)

```ts
Watcher, untrack, currentComputed, introspectSources, introspectSinks, hasSources, hasSinks
```

The low-level API of the proposal: watchers and introspection. It works on `Signal.State` / `Signal.Computed` nodes only, not on the functions returned by `signal()` and `computed()`.
