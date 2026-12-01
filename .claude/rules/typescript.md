---
paths:
  - "**/*.ts"
---

# TypeScript in this repository

## Types

- The public functions that need explicit parameter and return types are the ones `public-api.ts` exports.
- `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` are off.
- `readonly` on properties/arrays never reassigned matters most in `packages/common/src/models`.

## Imports

- A package exposes its API only via `src/public-api.ts`; other packages are imported through the `@xaendar/*` aliases, never their internal files.
