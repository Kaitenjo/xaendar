# Compiler extensions

A compiler extension teaches the template compiler new syntax: `@keyword` blocks with parameters, branches and a content (`@plural`, `@shout`), and attributes an element takes for itself (the `i18n` attribute of `@xaendar/i18n/compiler`). It is a module of Node, loaded by the Vite plugin, the CLI and the language server, which then compile, type-check and show in the editor what the extension adds. The guide with every file of a working example is the page the site's page "Writing a compiler extension" (`/en/tools/compiler-extensions`, source `src/docs/src/pages/tools/compiler-extensions`, its example in `src/docs/src/snippets/tools/compiler-extension`, run by `packages/ssr-compiler/src/guide`). Read it before writing one: this file is its summary.

## Using an extension

Two ways, which can be combined:

- **A dependency declares it**: the package.json of the package providing it has `"xaendar": { "compilerExtension": "./dist/compiler.js" }`, a path of a file inside the package (a `./` path that does not leave it). The compiler looks in the `dependencies`, `devDependencies`, `peerDependencies` and `optionalDependencies` of the project, and in the dependencies of the packages providing an extension, and loads each one that declares it with no other setting (`@xaendar/i18n` is the first, with `@xaendar/i18n/compiler`).
- **A list**: `"compilerExtensions": ["@acme/shout", "./tools/audit.js"]` in `xaendar.json`: names of packages (which must declare the field above) or paths starting with `.`, resolved from the folder of xaendar.json. A path of the project must be a JavaScript module already built (no `.ts`).

Load order: the listed ones in the order written, then the dependencies, sorted by the name of their package. One both listed and a dependency loads once. Two extensions with one name are an error naming both sources (errors/build.md, "Compiler extensions"). The workspace list goes to every library of `libs`; a `libs` entry has no list of its own.

The Vite plugin (`xaendarPlugin`, and `buildLibrary` through the same option `compilerExtensions`) loads the extensions once, in its `config` hook, so a failure stops the command with an error and its stack. The language server loads them per project and watches `package.json`, `package-lock.json`, `xaendar.json` and the modules of the extensions: a changed module warns once "reload the window to load the new code of <name>" (a module is imported once per process). The Claude plugin registers no watchers: restart the language server after a change.

## Writing one

The module default-exports what `defineExtension` returns (or an array of them, or exports them as `extensions`), imported from `@xaendar/compiler/extension`:

```ts
import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension';

export default defineExtension({
  name: '@acme/shout',                 // the name of the package, with no colon
  apiVersion: EXTENSION_API_VERSION,   // 1: another value is an error naming both versions
  lexer: { blocks: [{ keyword: 'shout', parameters: 'required', branches: [{ keyword: 'other' }] }] },
  typeCheck: { shout: typeCheckShout },
  clientGenerator: { shout: generateShout },
  serverGenerator: { shout: generateServerShout },
  walk: { shout: node => ({ expressions: [...], scopes: [...] }) },
  runtimeImports: { client: [{ module: '@acme/shout/runtime', names: ['_shout'] }], server: [{ module: '@acme/shout/server', names: ['_shoutUpper'] }] },
  editor: { keywords: [{ keyword: 'shout', context: 'content', detail: '…', insert: 'shout (${1:text}) {\n  $0\n}' }] }
});
```

- `lexer.blocks`: the blocks. One with `parameters` (`'none' | 'optional' | 'required'`), a content and `branches` is read by the generic lexer and parser and gives a node of `kind` = its keyword; `body: 'branches'` (with `parameters: 'required'`) makes the braces hold only the branches, as a `@switch` holds its cases, and no content: a branch declared `{ keyword: 'case', parameters: 'required', repeatable: true }` is the compiler's `@case`, and several blocks may declare the same branch alike (`@plural` and `@select` share `@other`; the node keeps the branches in `ExtensionNode.branches`, `toBranchNode` reads one as a node, `describeBranch` renders it through `_switch`/`_runIf` as a `@switch` does); one with `state` reads its text through a function of `lexer.states` (`LexerState`) and `parser.<kind>`.
- `typeCheck.<kind>`, `clientGenerator.<kind>` and `serverGenerator.<kind>`: required for every kind of node. The generators write the code of the node (`line`, `plain`, `indentLines`, `mappedExpression` of `@xaendar/compiler/extension`), reading expressions with `resolveExpression` and the scope with `readsName`, opening scopes with `typeCheckScope`. The client and the server functions must create the same nodes in the same order, with the same names: the browser hydrates what the server wrote.
- `walk.<kind>`: gives the expressions the node evaluates and the scopes it opens (name and role of each variable), for the usages, the unused variables and the editor. Without it a node's expressions are invisible to them.
- `runtimeImports`: the helpers its generated code imports, by module; the compiler writes the import only when the code uses one, and a `kinds` list on an import limits it to the templates holding a node of those kinds (`@xaendar/i18n` imports `pluralCategory` for a `@plural` only).
- `element`: `names` reserves attribute names (and `name.sub`) on every element; `attributes` runs when the element's attributes are read (it may remove the ones it takes, with `attributes.splice`) and returns data kept with `getElementData(node, name)`; `content` runs once the children are parsed. Both throw an `Error` whose `cause` is the span the message is about. Reserved by the compiler: class, style, part, attr, is. Keywords reserved: for, if, empty, else, switch, case, default, hydrate, client, placeholder, render, let, import, try, catch, defer, loading, error, await.
- `transform(ast, context)`: rewrites the tree of a template before its code is written, returning the nodes to generate. `compile` and `compileServer` run it (so the browser and the server write the same template; the type check and the editor never do, they see the template as written) for an extension whose name is a key of the `extensionOptions` of the build (`context.options` is its value: the Vite plugin's `i18n` option reaches `@xaendar/i18n` so), in the order of the registry. `ast` is a fresh parse, never shared: change it or return a new one. A node it makes takes the `span` of the one it replaces; `context.report({ message, span })` gives a warning to `onWarning` of the compile (Vite shows it with the template and the position), and throwing an `Error` whose `cause` is a span fails it (`[Transform]`). `context` also has `source` and `registry`. `compileWith(…, { extensionOptions })` of `@xaendar/compiler/testing` specifies it (its warnings are among the diagnostics).
- `transformModule(module, context)`: the same for the scripts of a project, which a template compile never runs. The Vite plugin calls it, for an extension whose name is a key of the `extensionOptions` of the build, on each `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.mts` and `.cts` module of the project (never one of `node_modules`, a virtual module or one with a query), after the plugins before it transpiled it, so `module.code` is JavaScript. `module` is `{ code, fileName }`; `context` has `options`, `report({ message, span })` (a warning with the file and the line) and `typescript`, the TypeScript namespace of the host, which the extension uses and never imports as a value (`import type` only, `ExtensionTypescript`). It returns `{ code, map? }` (a `magic-string` map with `hires: true` composes with the component transform's; an extension returning none leaves the module with no map) or `undefined` to leave the module as it is; an `Error` whose `cause` is a span (offsets in `module.code`) fails the build with the file, the line and the code. `@xaendar/i18n` replaces the `msg` of the code with it. A registry rejects a `transformModule` that is no function.
- `editor`: `keywords` (proposed after `@`, `context: 'content'`, `{ after: '<keyword>' }` for a branch following its block, or `{ inside: '<keyword>' }` for a branch between the braces of a block of branches; both take a list), `hover`, `definition`, `semanticTokens` (the types `property`, `event`, `decorator`, `variable`, `function`, the modifier `readonly`; a span on one line) and `layout` (for the blocks with a lexer state of their own). Each call is wrapped: one that throws is logged and skipped. An extension runs inside the language server, which bundles its own TypeScript: it must not import `typescript`.

## Testing

`@xaendar/compiler/testing` gives `compileWith(extensions, template, { signals, server })`, which compiles a template with the extensions and returns the generated code (and the diagnostics), and `fakeExtension`, a ready extension to build on. `server` takes the compiler of the server (`compileServer` of `@xaendar/ssr-compiler`), which `compileWith` leaves out when only the browser is checked. Check the client and the server code write the same nodes, that a helper is imported only when used, and the diagnostics' spans.

## Publishing

Build the module to JavaScript, declare it in `xaendar.compilerExtension`, add the package to `files` and to the dependencies of whoever uses it (or list it in `xaendar.json`). The module of the extension (Node) is an entry of its own, which no application bundle imports; the runtime helpers the generated code imports (`runtimeImports`) are ordinary entries of the package, for the browser and for the server. `@xaendar/compiler` is a peer dependency of the package, optional when its entry for the browser never imports the extension.
