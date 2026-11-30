---
paths:
  - "packages/common/**"
---

# @xaendar/common

General utilities with no `@xaendar/*` dependency, for the packages and the applications; every export is documented on the site. `toSameOriginPath` is imported by the `server.ts` that `xd new --ssr` writes.

`SmallSet` holds the sources and sinks of the `signals` nodes: the item alone, an array of 2–32 items (of their exact number up to 8, replaced by `concat` at each item added: a `push` into an exact array reserves sixteen more slots), a `Set` beyond. Its functions return the value to store. Items are objects that are neither arrays nor `Set`s.

Logic belonging to Xaendar itself (rules of the templates, the runtime or the build that several packages must apply alike) goes in `@xaendar/internals`, never here.
