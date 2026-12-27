---
paths:
  - "packages/design-tokens/**"
---

# @xaendar/design-tokens

The design tokens (custom properties) of a project built by Vite, whichever framework it is written with. Never import another `@xaendar/*` package, nor install a dependency: a Vue or Svelte project uses it alone. `vite` is an optional peer, for its types. It runs on the versions of Node Vite accepts (`engines` of its `package.json`, which the build keeps), not only on the one of the other packages: no API newer than Node 20.

- `designTokens` (plugin): `configResolved` finds the stylesheets (`resolveTokenFile`: a file of `dir`, else one a package exports; a missing one is an error), `config` excludes `LightDark` from Lightning CSS (a number, `1 << 20`, compared with `Features.LightDark` by its spec): rewritten, `light-dark()` follows only the `color-scheme` of the stylesheets Vite reads, never the one of a `style` or of a shadow root, in the build alone. `transformIndexHtml` is `order: 'pre'`: Vite then bundles the links (or serves them, `/@fs/` out of its root) and writes the base before them, so they hold none.
- The CLI adds the plugin for the `tokens` of `xaendar.json`; the Xaendar plugin of `build-tools` knows nothing of it, only `buildLibrary` does (`listDesignTokens`, `readFileVariables`), for the `tokens` of a library.
- `DesignTokenProject` reads the files from the disk, all of them, not the modules loaded so far: the dev server would warn about names a component not loaded yet declares. The plugin gives it the root of Vite and `folders`, out of `dir` or not, and has the dev server watch the ones out of the root. It follows the stylesheets of packages the files import (`resolveStylesheet`: the conditions and the fields `style`, `sass` and `less`, which Node does not read, before what Node finds; a script is never one). `variables` is the same object while no file changed. `getWarnings(path, variables)`: give the variables when checking many files.
- Everything is read from the text (`readFileVariables`), never from a syntax tree nor from the compiled CSS: names keep their place, and the readers know every framework. What is Xaendar's (`style.--name`, `@HostAttribute('style.--name')`, `styleUrl`) is only one more way to write a name. A name found by mistake spares a warning; a warning given by mistake is a bug: when what a file means is not known (a mixin, a name wholly interpolated), say nothing. A statement keeps the 64 outer rules holding it (`MAX_RULES`): each copies them, and a stylesheet nesting thousands exhausted the memory of the language server.
- Always warnings, never errors, whatever the disk answers: a folder that cannot be read is empty, a path the system refuses is missing. Five of them, in `warnings.utils.ts`.
- `isMisspelling` is strict (it accuses a name with a fallback), `findClosestName` loose (it only suggests).
