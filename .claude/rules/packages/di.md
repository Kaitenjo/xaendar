---
paths:
  - "packages/di/**"
---

# @xaendar/di

Dependency injection for any web component, independent of `core`, the compiler and the signals: a value that changes is a signal a provider gives, never pushed by the injector (no subscription, no callback per consumer).

- Tokens: a `DIToken` or a class. Providers: a class, or `{ token, value | class | factory | existing }`, checked when given (`checkProviders`); in a list the last one wins for a token. `ProvidersOf` types each provider against its own token (`NoInfer` on what is not the token).
- Declared on a class (`@Provide`, callable without decorators as `Provide([...])(Class)`): `CLASS_PROVIDERS`, the parent classes' first, an undeclared class resolved from its parent at its first lookup. On a node with `provide()`; at the root with `provideRoot()`, a `DIToken` `factory` or `@ProvideIn('root')`.
- Multiple: a `DIToken<V[], true>` with `{ multi: true }` (type and flag both, no partial inference), or `multi: true` on the provider of an array token; each provider gives one element (`ItemOf`). At a node the providers of a token are all multiple or none (`checkMultiple` on the merged lists). `collectIn` creates each element in its slot and keeps the frozen array in `MULTIPLE_VALUES` by state; the root's in `rootValues`. `merge` (`MERGE`, array tokens only by the overloads) concatenates every level, the root included, farthest first, always an array.
- Lookup (`lookup`): the node, its `parentNode`, the `host` of a shadow root (`nodeType` 11), up to the top, then the root of its document: the top when `nodeType` 9, else its `ownerDocument`, else `DETACHED_ROOT`. The parent the node is declared in, never the slot showing it. The server DOM of `@xaendar/ssr` gives `parentNode`, `host` and `nodeType`, never importing this package.
- Memory: a node keeps nothing until a value of its providers is injected, then one exact array `[providers, ...values]` in `STATES` (`NOT_CREATED`, `CREATING`). `@Inject` keeps the value in the accessor's storage, its `get` created per declaration. No closure per element or per injection; the root keeps a `Map` per document (one per page on the server).
- `inject(token)` works only while a provider creates a value (`creator`); `inject(node, token)` and `@Inject` throw for a node not connected (`isConnected === false`), which would keep a value of the root.
- A circular dependency is told by `CREATING` and named from the `creating` stack. `disposeProviders(node)` calls `[Symbol.dispose]()` on what classes and factories created (for a document, its root's too) and empties the slots; `resetRoot()` forgets the root's providers and values without disposing of them.
- Specs: happy-dom; decorators applied by hand, since the transform of the `packages` Vitest project has no decorator syntax.
