---
paths:
  - "packages/signals/**"
---

# @xaendar/signals

TC39 Signals polyfill (`Signal.State`, `Signal.Computed`, `Signal.subtle.Watcher`, `effect()`), installed as the global `Signal` by `loadSignals()`.

It follows the proposal and knows nothing of the packages above it: change it only for bugs of the polyfill. When `signal()`, `computed()` (`packages/reactivity`) or the inputs, models and queries (`packages/core/src/signals`) do not fit `Signal.subtle` or `instanceof`, adapt them there.

- What a `finally` puts back (`GLOBAL_STATE.computing`, `frozen`) is assigned, never restored by a call: a stack overflow in deeply nested computations would overflow that call too, leaving a computation active for the life of the process (every signal read afterwards, by any request of a server, its source). `#computeValue` keeps the computation it interrupts in a local, as `untrack` does.
- Propagation through sinks (`State.set`, `setState`, the recalculation) and the unlinking of the sources an evaluation no longer reads go through `forEachSettled`: a `notify` or `unwatched` throwing does not stop the next items, the first exception thrown once all are visited, after the state change (a Computed left `~computing~` read as a cycle for good).
- A Computed without sinks is not told of changes: it evaluates again at a read only once `GLOBAL_STATE.version` moved since its evaluation (any `State` set). Evaluated at every read, a Computed shared by several paths (diamonds) ran once per path at the first read of a graph, exponentially.
- A `~dirty~` Computed is evaluated itself before its other stale sources (`#findDeepestStale` stops at it), as the reference polyfill does: evaluated first, a source a guard no longer reads ran with a state its callback may not expect.
