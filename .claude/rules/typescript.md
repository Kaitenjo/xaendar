---
paths:
  - "**/*.ts"
---

# TypeScript in this repository

## Types

- The public functions that need explicit parameter and return types are the ones `public-api.ts` exports.
- What an exported function or a public method returns to applications is written out where it would be a function or constructor type of `@xaendar/types`: `() => void`, not `NoArgsVoidFunction`, `new () => T`, not `Constructor<T>`. A library exporting the result has that name inferred in its own declarations, and with pnpm, which does not give it `@xaendar/types`, TypeScript stops with TS2883. Parameters can keep the names, and what a decorator returns, applied and not exported.
- `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` are off.
- The `lib` of the root `tsconfig.json` ends at `ES2024`, what Node 22 and the browsers of the Installation page (Chrome and Edge 125, Firefox 126, Safari 17.4) have: never widen it to call a newer method (`Map.prototype.getOrInsert`, the helpers of the iterators, the operations of `Set`, `Promise.try`, `RegExp.escape`). The one exception is `Symbol.dispose`, `undefined` in Firefox before 141 and Safari before 27.3: declaring and calling `[Symbol.dispose]()` works there all the same, `using` in the code of the browser does not (`Object is not disposable`). `dom` holds newer members too, which nothing refuses: check on MDN the ones you add (`URL.parse` needs Chrome 126 and Safari 18: `URL.canParse`, then `new URL`), and replace the ones those browsers lack (`typeof parentNode.moveBefore === 'function'`).
- `readonly` on properties/arrays never reassigned matters most in `packages/common/src/models`.

## Imports

- A package exposes its API only via `src/public-api.ts`; other packages are imported through the `@xaendar/*` aliases, never their internal files.

## Console

- With more than one argument the first one of `console.*` is a format, where a `%c` or a `%d` of a URL, a path or a name takes the argument after it, often the error: write `%s` in its place and give the value apart (`console.error('✖  The page of the route %s cannot be written', route, error)`), or `'%s'` as the format of a whole message.
