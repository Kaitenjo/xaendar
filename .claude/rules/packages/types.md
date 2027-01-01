---
paths:
  - "packages/types/**"
---

# @xaendar/types

Shared public TS utility types (constructors, decorators, functions) used across every other package. No `@xaendar/*` dependencies.

- `LiteralUnion` takes no base type: with one as a parameter, `Base & {}` is reduced to `string` and the values are no longer suggested. Whoever adds the numbers needs `Base & Record<never, never>`.
- A type not exported stays in the package only when the signature of an exported one names it (`KeysOf`, `NotInferred`), and the page of that one explains it.
