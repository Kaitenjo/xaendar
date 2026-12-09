---
paths:
  - "packages/cli/**"
---

# @xaendar/cli

The `xd` CLI (`commander`, `src/commands/`).

- `start`, `build`, `test`, `prerender` first `chdir` into the project holding the working directory (`enterProject`), as npm runs a script, so they work from any of its folders, a workspace library included.
- `new` and `generate library` check the folder of the project (`checkProjectDirectory`: empty or missing, the closest part of its path that exists a folder the user may write in; a link is read itself, so one leading nowhere is no missing folder) before asking anything, then check it again and create it with its missing parents (`createProjectDirectory`): it may have been filled while the style was asked. The folders are created one at a time, never with `recursive` (which never returns under `/proc`), a failure printed as an error of the command.
- `xaendar.json` is read only by `readXaendarConfig` and `readProject`, which check it (`validateXaendarConfig`: the type of each field a command or the plugin reads, `ssr.entry` and the `root` of each library required, the other fields left as they are) and exit naming the file and the field: a new field read from it gets its rule in `XAENDAR_CONFIG`.
- `createBabelPlugin` imports nothing of build-tools: the root `vitest.config.ts` uses it too. Babel-transpiled modules import the decorator helpers from `virtual:xaendar-babel-helpers`, so a bundle holds one copy.
- A library has no `security` (the project using it sets it) and no `styles` (`assertNoLibraryStyles` rejects them in `libs`); without `strictEvents` it inherits the workspace's.

## Rendering on the server

- `ssr.entry` has no extension (`resolveSsrPaths` rejects one). `build` builds the server after the browser, exiting first when `ssr.outDir` holds the browser's (`resolveConfig` in mode `production`), which the server build, emptying its folder, would remove; `prerender` builds, then writes each route rendered by the built entry (the file the build wrote, which `buildProject` returns: `.mjs` in a package not declaring `"type": "module"`) into the client build (its folder read in mode `production`, as the build); before writing any page it exits when `index.html` holds no outlet or a route leads outside of the build or names a path it holds (`findTakenPath`). With `csp`, each page gets a first `<meta http-equiv>` (`findPolicyIndex`: after the `<head>`, else the `<html>`, else the doctype, never before it, which is quirks mode; after a `<meta charset>` following it, which must stay in the first 1024 bytes) with the `sha256` of its inline `<script>` (no `src`) and `<style>` added to `script-src`/`style-src` (a missing directive starts from `default-src`, else `'self'`), hashed as the browser reads them (`\r\n` and a lone `\r` read as `\n`). The elements and the `<head>` are read by `scanElements` as the HTML parser reads start tags (comments and end tags passed over, the doctype kept, quoted attribute values, whole tag names, raw text up to its end tag, a tag the page ends in dropped), never with a regular expression.
- `new --ssr`: `server.ts` imports the built entry by URL, so the project type-checks before its first build. It serves a file of the client build its path names (`readBuildFile`: never outside of it, never `index.html`, by its name or by its content, which another name reads on a file system ignoring the case), a 404 for a missing one with an extension of `CONTENT_TYPES` but `.html`, and renders any other path: a dot does not make a path a file (`/users/john.doe`). Templates never read the flag: `new` picks `CLIENT_RENDERING` or `SERVER_RENDERING` (`commands/new/rendering`).
- The generated `entry-server.ts` gives up on a page after `RENDER_TIMEOUT` (`AbortSignal.timeout`), so that a request never answered holds neither the response nor the page; `server.ts` then sends the root component.
- `render(url)` always receives `toSameOriginPath` of the request or route, in `server.ts`, the dev server and `prerender`.

## Workspaces and libraries

- `libs` of a workspace's `xaendar.json` is keyed by package name. `generate library` is refused inside a workspace; `add library` writes nothing when `tsconfig.json` is not plain JSON, unless it has the paths of the library already (`hasLibraryPaths`, reading comments and trailing commas as TypeScript does): it then leaves the file as it is. `test` looks for specs in the whole workspace. `generate component` reads the workspace holding `--path` (else the working directory), as `generateComponent` reads the style from it.
- A workspace has one `node_modules`, next to its `xaendar.json`: `createCachePlugin` puts Vite's `cacheDir` there (unless configured) and `test` Vitest's `fsModuleCachePath`, also from a library folder, whose own `package.json` would otherwise get a `node_modules` of caches.
- A workspace declares a library in `libs` (`isWorkspace`): an empty `libs` is a project again, which `build` builds, `test` reads from the root of Vite and `generate library` creates a workspace in.
- `build` in a workspace builds every library in `libs` order, or the one named by package or folder (`findProjectLibrary`: a package name first, a folder of several libraries an error); a library builds after the workspace libraries it depends on (`dependencies`/`peerDependencies`) and receives their builds. Cycles and `build <library>` outside a workspace exit with an error.
