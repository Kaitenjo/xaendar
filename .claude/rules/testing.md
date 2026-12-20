---
paths:
  - "**/*.spec.ts"
---

# Testing

- Vitest, environment `node`; specs live next to their source as `*.spec.ts`.
- Coverage stays at 100% (lines/functions/branches/statements) over `packages/**/*.ts`; specs, `vite.config.ts` and the `*.directive.ts` of `directives`, `forms` and `router-directives` are excluded (`vitest.config.ts`). CI runs on Linux: no branch covered on one system only.
- Two root Vitest projects: `packages`, and `directives` (`packages/directives`, `packages/forms` and `packages/router-directives`), whose specs are transpiled by the CLI's `createBabelPlugin` as `xd test` does (`npx vitest --project directives`).
  - Without the Xaendar compiler there: a spec mounting a component registers its render by hand (`_defineRender(Component, function () { …; return _scope(null, { size: 5, nodes: 5 } as never); })`, under `// @vitest-environment happy-dom`, `loadSignals()` in `vi.hoisted` and the modules imported after it), then mounts it with `createFixture` of `@xaendar/core/testing`, a directive applied by its `directives` option and children by `content` (the harness specs of `directives/src/testing`).
- `npm test` runs `typecheck:specs` first (`pretest`): a spec with a type error fails it even when Vitest passes.
- The specs of `src/docs` run with `npm test --prefix src/docs` (`xd test`: happy-dom, the Babel and Xaendar plugins, `loadSignals()`), mounting components by tag.
