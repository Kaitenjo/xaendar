---
paths:
  - "**/*.ts"
---

# TypeScript

## Types

- Strict `tsconfig.json`; explicit parameter and return types on public functions (`public-api.ts`).
- No implicit `any`: precise types, or `unknown` + narrowing. Unavoidable casts go through `as unknown as <T>`.
- `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` are off: handle optionals explicitly and validate at runtime where it matters.
- Derive a type from its sources (`Pick`, `Omit`, `Exclude`, `Extract`, `Parameters`, `ReturnType`, mapped types, `Type['member']`…) instead of redefining it; a standalone type only for members that exist nowhere else.
- `readonly` on properties/arrays never reassigned, especially in `packages/common/src/models`.
- A global the TS DOM library lacks (`trustedTypes`, a `window` property) is declared by module augmentation in a `.d.ts` of the package (`src/globals.d.ts`, `src/window.d.ts`), its type in a `*.type.ts`; never read through a cast of `window` or `globalThis`. A `window`-only property goes in `interface Window { … }` inside `declare global`.

  ```ts
  // ✗ (globalThis as unknown as { trustedTypes?: TrustedTypePolicyFactory }).trustedTypes
  // ✓ src/globals.d.ts
  declare global {
    var trustedTypes: TrustedTypePolicyFactory | undefined; // globalThis and window
  }
  export { };
  ```

## Imports

- `import type { … }` for type-only imports; no undeclared side-effect-only imports (`noUncheckedSideEffectImports`).
- A package exposes its API only via `src/public-api.ts`; other packages are imported through the `@xaendar/*` aliases, never their internal files.

## File layout (`packages/*/src`)

- Suffixes: `*.type.ts`, `*.model.ts`, `*.utils.ts`, `*.decorator.ts`, `*.spec.ts`.
- One file per folder: `pippo.<suffix>.ts` lives in `pippo/` (the part before the first dot), with only its `pippo.<suffix>.spec.ts`. Grouping sub-folders are fine (`plugin/plugin-utils/plugin.utils.ts`); `public-api.ts` and `index.ts` directly under `src/` are exempt. Before adding a spec for a file not isolated this way, move it into its folder.
- Every `type` and `interface` (helper types included, specs exempt) has its own `<name>.type.ts` (`ServerShadowRoot` → `server-shadow-root.type.ts`), imported with `import type`, never declared in another file. It sits directly in the nearest `types/` folder or the one fitting what it describes (`dom/types/`), or in a grouping sub-folder (`types/tokens/`): a `*.type.ts` has no spec, hence no folder of its own (`types/server-output.type.ts`).
- Every new `*.utils.ts`/`*.model.ts` with logic needs a `*.spec.ts`: coverage stays at 100%.
