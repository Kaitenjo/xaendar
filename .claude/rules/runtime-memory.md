---
paths:
  - "packages/core/src/**"
  - "packages/signals/src/**"
  - "packages/compiler/src/**"
  - "packages/ssr/src/**"
  - "packages/ssr-compiler/src/**"
  - "packages/directives/src/**"
  - "packages/di/src/**"
---

# Memory of small, numerous objects

Code running once per instance (per `@for` item, element, binding, signal node: `_Context`, the `utils/` called by generated render code, the nodes of `@xaendar/signals`) is multiplied by tens of thousands: a few bytes there are megabytes. Elsewhere, write the clearest code.

- **Arrays**: V8 grows a backing store to ~1.5 × the new length + 16 slots and never shrinks it (one element pushed into `[]`: ~184 bytes in Node, against 56 for `[item]`). Exact length: literals, `new Array(n)` filled within its length, `map`, `slice`, `concat`, rest parameters. Spare slots: `push` or an index past the end, `filter`, spread with extra elements, `Array.from` of an iterable of unknown length.
  - A list usually holding 0–1 elements is `null`, then the item itself or `[item]`, then an array of the exact number replaced by `concat` while it is small (`pushCleanup`, `addToSmallSet`): any `push` into an array of the exact length, `[first, second]` included, reserves room for sixteen more. `push` only once the list is long enough for the copies to cost more than the room. A getter returns a shared `Object.freeze([])` when empty, if callers only read it.
  - Keep a rest parameter as it is; copy-on-write lists copy with `concat`/`slice`, never spread.
- **Sets and Maps** allocate a hash table (~140 bytes) even when empty: for 1–2 items use an exact array, or create them lazily on first insertion.
- **Closures**: a function created inside another is a new object (~60 bytes plus context) per call. Where it would be per instance, declare it once at module level or on a shared prototype, passing data as parameters or through `this`. Closures of one scope share a context: one reading a large value keeps it alive for all.
- **Verify** by measuring before and after (`process.memoryUsage().heapUsed` after `gc()`, or a heap snapshot): a seemingly lighter version can allocate more (a lazy `??= []` then `push`).
- **Document** every memory-saving choice that looks odd or worse than the obvious code (fixed argument slots instead of a closure, state in an object passed to a module function, `null` instead of an empty array, a union accepting an object or a function…) with an `N.B.` paragraph in the declaration's JSDoc: what was chosen, what it saves, which obvious alternative it avoids, and `Do not ...` replace it. Without it, the code gets "fixed" and the memory comes back.
