---
paths:
  - "packages/build-tools/**"
---

# @xaendar/build-tools

The Vite plugin (`xaendarPlugin`) and `buildLibrary`.

## Plugin

- Hooks never test their environment: they call its strategy, `state.strategies[this.environment.config.consumer]` (`costants/plugin-strategies.ts`): `SERVER_STRATEGY` for the server consumer with `ssr` (stylesheet as a string, no type-check), else `CLIENT_STRATEGY`.
- The `config` hook always defines core's `__XAENDAR_HYDRATION__` (`ssr`), `__XAENDAR_DEV__` (`false` in mode `production`) and `__XAENDAR_SECURITY__` (`toRuntimeSecurity`, which validates `trustedOrigins`): the bundle drops hydration or development checks without them. With `ssr` it bundles every `@xaendar/*` package and the compiled libraries into the server code (`ssr.noExternal`): Node would import them as published, where no `define` applies (the server rendering with the default `security`, in development mode), and an external library would import a second copy of core.
- File caches (`cacheRealFiles` of language-core, `cacheDeclarationFiles` of the compiler) are enabled in `buildStart`; `watchChange` invalidates them first. A new way of changing the files they read must invalidate them too.
- Templates are type-checked by `reportTemplateDiagnostics`, never per component as it is served outside watch mode (each new shim made TypeScript rebuild the program):
  - dev server: `TypeCheckQueue` runs every queued check on one program once served files pause (300 ms, deliberate, see its JSDoc), passing over a shim the program no longer holds (TypeScript throws on it, ending the run);
  - build: `state.pendingTypeChecks`, all checked in `buildEnd`, then the whole program;
  - watch mode: each template in `transform`.
  - only the environment type-checking clears the shims and the dependencies of a component it compiles again (`clearDependenciesForComponent`): the server's would drop the files of the types its check read, which only the check of the browser registers;
  - each component has its shim, named after its file and class (`createShim`: `pair.ts.Second.__typecheck__.ts`), so two components of one file are both checked: the queue is keyed by shim, the shims of a file are registered (`registerShim`) and removed together (`removeShims`) when it is compiled again or a file it depends on is deleted. The shim imports each class by the name its module exports it as (`findExportName` of `language-core`: `export default`, `export { X as Y }`), under the name of the class.
- `transform`:
  - reads only the files of the project: a virtual id (`\0…`) or one with a query (`App.vue?vue&lang.ts`) of another plugin is left untouched;
  - styles: the project's `styles` (empty for `buildLibrary`, never for a workspace library component), then each `styleUrl` file, one style module per file; a missing `styleUrl` file fails (it would otherwise give no stylesheet silently), and so does the `load` of a style module whose file is gone (deleted once its component compiled);
  - event-name diagnostics and `findReflectedInputs` are `this.warn`, never failures; without `ssr`, `@hydrate`/`@client` fail;
  - dev server: `injectDevSource` gives each class its file path, so a re-evaluated module replaces its own class, never another file's class named alike: the components', and the directives' of any TypeScript file (`markDirectives`, `getDirectiveDeclarations` of the compiler; a file naming no `Directive` is not read).
- Server rendering of the dev server (`renderPage`): sets `globalThis[Symbol.for('xaendar.devServer')]` (`DEV_SERVER`, removed on close) before loading the entry, which it evaluates again once one of its modules changes while the others keep their state: `provideRoot` of `@xaendar/di` then replaces the root's providers instead of throwing.
- `getExportPartsWarnings` is reported from the client strategy only; child templates are not watched, so a warning can stay stale in dev until the parent reloads.
- A template is compiled from the metadata of what it imports, whose files its module imports statically: when one changes, the dev server only soft-invalidates the template module, reusing the old render function. `hotUpdate` hard-invalidates the template modules importing the changed file (and the components whose template imports it, for the type-check), and `watchChange` clears its metadata (`clearMetadataForFile`), since the template module is loaded again before the changed file is transformed. What an imported class inherits shapes its metadata too: `resolveTemplateModules` watches the files of its base classes (`findInheritanceFiles` of the compiler, re-exporting barrels included, packages left out) and registers them as dependencies of its file, so that the template module is hard-invalidated (in dev) or loaded again (in a watched build) when one changes, and `watchChange` clears the metadata of the files depending on the changed one.
- A module whose `load` fails links no watched file to the module graph (Vite records `addWatchFile` only for a load returning): `hotUpdate` compiles again the components of a style file no module of the environment holds (`!modules.length`), and the `load` of a style module registers the file its error points at (`findStyleErrorFile`: the span of a Sass error, the `filename` of a Less one) for the components of the stylesheet (`shareStyleDependency`).
- The ids of the template and style modules hold the absolute path of their file as it is, but for `%` (`escapeModulePath`: `~25`, and `~7E` for `~`), and the names of the members of a template module as they are (identifiers: `größe`, never `encodeURIComponent`): the dev server decodes the URL the browser requests, so a percent-encoded character would be another module, and a raw `%` a malformed or another path.
- A new runtime helper the compiler emits must be added to the import list of `generateTemplateModule`.
- A template module imports for side effects the modules of `resolveTemplateModules` (not `@import lazy`), except the ones loaded dynamically (`@hydrate`, `@defer`), which become chunks; `getServerDependencies` leaves out what only a `@client` or the non-placeholder parts of a `@defer` need.

## Static components

Only with `ssr.staticComponents`: `findStaticComponents` spreads interactivity through the templates until nothing changes (a component the browser may create makes interactive everything it renders, at any depth). The module of an interactive template imports by name what it needs besides the components (a directive, a function, a constant, an enum; not `@import lazy`): the components of the module declaring it are interactive (`ComponentNode.imports`), since a static module is replaced. Never in the dev server (a save would change other components and lose HMR); specs and the server entry are ignored. A static module (`generateStaticModule`) imports the modules of what its components render and exports each of its classes as `undefined`, by name or as `default`: the template of an interactive component rendering one imports it for `_checkGlobals`, and the bundler rejects a missing export even where the check is dropped.

## Libraries

- Workspace libraries: aliased to their sources; their files compile with their own `ssr`, `customElements`, `strictEvents` (`findWorkspaceLibrary`). A library has no `security` (the project using it sets it): its templates are type-checked with the defaults. Components of a library without `ssr` are client-only on the project's server (`markClientOnly`), as in its build.
- `buildLibrary` (`library/`):
  - fails on an entry that is not a file of the program (written without extension, left out by its `tsconfig.json`), a component outside the folder, or in its `server/` with `ssr` (the server build empties `<outDir>/server`), a selector declared twice, and, before writing anything, a binding type reading a name its module does not export or a source outside the library (the package's declarations would not hold it), and the options and declaration diagnostics (`checkLibraryDeclarations`, before the builds empty `outDir`); the program drops the options moving declarations or writing build info and source maps;
  - `xaendar-elements.d.ts`, `xaendar-jsx.d.ts` (React 19, `on` + exact event name) and `xaendar-vue.d.ts` (`on${Capitalize}` only for lowercase event names, as Vue hyphenates) are written for libraries with components, customized built-in elements left out; `xaendar-manifest.json` is the only manifest (no `custom-elements.json`);
  - refuses an `outDir` holding the library or the working directory, or outside it (`assertSafeOutDir`): Vite empties it, forced by `emptyOutDir: true`;
  - clears the registry and language service first (libraries build in one process); `withLibraryDependencies` leads workspace dependencies to their builds, so they stay external.
- Compiled libraries a project depends on are read from their manifests, imported without watching. Their selectors are rejected for project components (`claimSelectors`); one two libraries define is a warning, the first keeping it (the application tells them apart with a scope).
