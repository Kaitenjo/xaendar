---
paths:
  - "**/*.spec.ts"
---

# Testing

- Vitest, environment `node`; specs live next to their source as `*.spec.ts`.
- Coverage stays at 100% (lines/functions/branches/statements) over `packages/**/*.ts`; specs, `vite.config.ts` and the `*.directive.ts` of `directives`, `forms` and `router-directives` are excluded (`vitest.config.ts`). CI runs the specs on Linux and, on the pushes to `main`, on Windows: no branch covered on one system only.
- A spec compares paths as the code gives them on each system: `join()`/`resolve()` for the ones of Node, `/` (`toPosixPath`) for the ones of Vite and TypeScript, `URI.file()` for the ones of the language server, and a path written inside code is given `/`, since a `\` is an escape there. A folder is linked with the type `'junction'`, which needs no rights on Windows.
- `vitest.config.ts` gives each test and hook 60 seconds (`src/docs/vite.config.ts` 30), for the specs compiling with TypeScript on a busy computer: a limit written in a spec wins over it, so only one raising it is written.
- Three root Vitest projects: `packages`; `directives` (`packages/directives`, `packages/forms` and `packages/router-directives`), whose specs are transpiled by the CLI's `createBabelPlugin` as `xd test` does (`npx vitest --project directives`); and `schematics`, outside the coverage, whose specs run the scripts of the release as it does, each in a process of its own, in a repository of a temporary folder with a `npm` of its own (`createRepository` of `schematics/src/testing`): nothing of the machine, of npm or of GitHub is reached.
  - Without the Xaendar compiler there: a spec mounting a component registers its render by hand (`_defineRender(Component, function () { …; return _scope(null, { size: 5, nodes: 5 } as never); })`, under `// @vitest-environment happy-dom`, `loadSignals()` in `vi.hoisted` and the modules imported after it), then mounts it with `createFixture` of `@xaendar/core/testing`, a directive applied by its `directives` option and children by `content` (the harness specs of `directives/src/testing`).
- `npm test` runs `typecheck:specs` first (`pretest`): a spec with a type error fails it even when Vitest passes.
- A spec on the cost of a function (a regular expression or a scan in linear time) measures the time of the processor, `const start = process.cpuUsage()` then `process.cpuUsage(start).user / 1000`, never `performance.now()`: on a busy computer the time of the clock counts the other processes too.
- The specs of `src/docs` run with `npm test --prefix src/docs` (`xd test`: happy-dom, the Babel and Xaendar plugins, `loadSignals()`) on the helpers of `@xaendar/core/testing`, as the Testing guide teaches: `createFixture` with `destroyFixtures` in an `afterEach`, `whenStable` (no hand-written `flush`), `press`, `focus`, `typeText`, `installFakeElementInternals`, and the harnesses of `@xaendar/directives/testing` and `@xaendar/forms/testing`.
  - By tag (`document.createElement('ex-…')`) only a test about the tag itself, or one reading a component never connected (`create` of `docs-demo`, which mounts nothing). A test moving a component with the DOM APIs puts it back in its own parent, which `destroyFixtures` then removes.
  - The source files of the examples and demos (`loadExampleFiles`, `loadDemoFiles`) are modules the server of Vite transforms, slower than any `waitFor` when every spec runs: the spec calls the same loader, whose imports the component's share, then `whenStable()`.
