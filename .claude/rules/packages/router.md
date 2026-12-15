---
paths:
  - "packages/router/**"
---

# @xaendar/router

Router for any web component, on `@xaendar/di` and never on `core`, the compiler or `@xaendar/signals` at runtime: its state is made of the global TC39 `Signal.State`/`Signal.Computed` the application installs with `loadSignals()` (types from `../signals/src/globals.d.ts`, included by `tsconfig.typecheck.json`).

- Routes are data (`Route`: `path`, `component` or `load`, `children`), typed as written by `defineRoutes`. `compileRoutes` creates one `RouteRecord` per route, once per router (segments split, nested records, the class once loaded, the running loading shared): nothing per navigation beyond the match.
- `matchRoutes(records, path)`: the first route in the order of the table whose segments match the beginning of the path and whose nested routes match the rest, or with no segment left (a route with nested routes matches alone, its outlet empty). Segments: static, `:name` (decoded, kept as written when the encoding is invalid), `**` (every segment left). The parameters of every level are merged, the innermost winning. A route without `component` nor `load` shows nothing: its nested routes are shown by the outlet of its depth.
- Specs: `node`, or happy-dom for the DOM, decorators applied by hand.
