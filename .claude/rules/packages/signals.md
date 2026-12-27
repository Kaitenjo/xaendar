---
paths:
  - "packages/signals/**"
---

# @xaendar/signals

TC39 Signals polyfill (`Signal.State`, `Signal.Computed`, `Signal.subtle.Watcher`), installed as the global `Signal` by `loadSignals()`.

It follows the proposal and knows nothing of the packages above it: change it for a bug of the polyfill, its weight, its memory or its speed, never to fit them. When `signal()`, `computed()` (`packages/reactivity`) or the inputs, models and queries (`packages/core/src/signals`) do not fit `Signal.subtle` or `instanceof`, adapt them there.

- What a `finally` puts back (`GLOBAL_STATE.computing`, `frozen`) is assigned, never restored by a call: a stack overflow in deeply nested computations would overflow that call too, leaving a computation active for the life of the process (every signal read afterwards, by any request of a server, its source). `#computeValue` keeps the computation it interrupts in a local, as `untrack` does.
- Propagation through sinks (`State.set`, `setState`, the recalculation) and the unlinking of the sources an evaluation no longer reads go through `forEachSettled`: a `notify` or `unwatched` throwing does not stop the next items, the first exception thrown once all are visited, after the state change (a Computed left `~computing~` read as a cycle for good).
- A Computed without sinks is not told of changes: at a read, once `GLOBAL_STATE.version` moved since its evaluation (any `State` set), it looks at its sources in the order read (`#hasChanged`, a Computed source brought up to date first) and evaluates again only when one changed (`#changedAt` of State and Computed, the version of their last change) or when the last evaluation threw (the source closing a cycle is not recorded). `#settleMissed` does the same as it becomes live, calling no callback: `~clean~`, `~checked~` or `~dirty~`. So a component suspended then resumed reruns only the effects whose signals changed. Evaluated at every read, a Computed shared by several paths (diamonds) ran once per path at the first read of a graph, exponentially.
- A `~dirty~` Computed is evaluated itself before its other stale sources (`#findDeepestStale` stops at it), as the reference polyfill does: evaluated first, a source a guard no longer reads ran with a state its callback may not expect.
- What only dev mode does (the logs, the check of the transitions) goes behind `DEV_CODE` (`utils/dev-mode`: `__XAENDAR_DEV__` of build-tools, `true` where nothing defines it) before `isDevMode()`, its checks being functions of the module: a build for production holds none of it, whatever `loadSignals` is given (`public-api.spec.ts`). Not the `DEV_MODE` of core, which reads `NODE_ENV` too: without the plugin the option alone decides.
- Every binding of a page is a Computed and a Watcher: a Computed keeps its state and what its evaluations left in the bits of one number (`costants/computed-flags.constant.ts`), the exception in the place of the value, `equals` with the callback only when given; a State keeps its options in one object only when given any. No new field, no private instance method (V8 adds a slot to every instance of a class having one): static, or a function of the module.
