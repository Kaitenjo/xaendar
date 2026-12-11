---
paths:
  - "packages/language-core/**"
---

# @xaendar/language-core

Language-service layer on `compiler`, used by `language-server` and `build-tools`.

- Single sources for the build and the editor: `getTemplateWarnings`, `getExportPartsWarnings` (always a warning; skipped for unknown or open parts), `getComponentParts` (from a library's manifest, or a project template parsed only, cached by its text, never stored in the metadata) and `getComponentDiagnostics` (`findReflectedInputs` as warnings).
- Options come from the nearest `xaendar.json`; under the `root` of one of its `libs` (an entry without a string `root`, still being written, holds no folder; `libs` of another shape no library), the library's own (`ssr` default `false`, `strictEvents` falling back to the project's, `security` `undefined`: a library's templates are checked with the defaults). `ssr` `false` makes the type-check reject `@hydrate`/`@client` and completions leave them out (with a `@client`'s `@placeholder`); `undefined` (no file) does neither. `@defer` is proposed everywhere. Rejected event names are warnings.
- `walkTemplate(ast, metadatas, visitor, true)` walks only what the server renders (both parts of a `@try`, only the `@placeholder` of a `@defer`). `getTemplateUsage` (static components): any call counts as reading a signal, a `@case` value reading one makes its whole `@switch` dynamic, and an element of a scope counts as logic (its shadow root needs the browser to give its elements their registries).
- `ProjectLanguageService.cacheRealFiles` (default instance, for build-tools) reads file versions, existence and module resolutions once until `invalidateRealFiles`: only an owner told of every change may enable it. The editor's instances read them at every request, the client watching only some files.
- A `ProjectLanguageService` keeps its `LanguageService` when the compiler options change (its host reads them, the module resolutions are read again): analyses made before hold it, so disposing it would break them. The `TemplateMetadataCache` of a project is created again instead (`getProjectContext`).
- `TemplateMetadataCache` reads compiled-library components/directives from their manifest; file metadata come from sources only. An entry keeps the files of the base classes of its components/directives (`findInheritanceFiles`): invalidating one drops the entries inheriting from it, and the analyses list them in `dependencies`, so the server revalidates the templates. The analyses also list there the templates of the project components they use (`findComponentTemplates`; a library's are compiled), whose parts their `exportparts` read. The definition of a library tag is left to TypeScript.
- A selector completion importing a class named like a local of the `@import` statements imports it under an alias (`toImportedName`: `Child as Child2`, the first free number), a tag finding its class by selector.
- Scopes: `analyzeTemplate` adds the copies of a scope's component/directive metadata, keyed by the qualified selector, to `metadatas` (not `imports`); an unreadable scope is an error on the specifier. The editor proposes `legacy:acme-button` (detail `Class - scope legacy`) and binds a qualified tag as its class. `findUnusedImports` counts a scope used when a tag or a directive it qualifies is (`scope.local` of the copies): the type-check code never references it.
