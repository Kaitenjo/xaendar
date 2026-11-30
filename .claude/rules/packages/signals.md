---
paths:
  - "packages/signals/**"
---

# @xaendar/signals

TC39 Signals polyfill (`Signal.State`, `Signal.Computed`, `Signal.subtle.Watcher`, `effect()`), installed as the global `Signal` by `loadSignals()`.

It follows the proposal and knows nothing of core: change it only for bugs of the polyfill. When core's signals (`signal()`, `computed()`, inputs, models, queries) do not fit `Signal.subtle` or `instanceof`, adapt them in `packages/core/src/signals`.
