# Xaendar plugin for Claude Code

Helps Claude Code write applications with Xaendar.

| Component | What it does |
| --- | --- |
| `xaendar` skill | Loaded automatically on Xaendar code. It covers the project layout, the template language, the component, directive and signal APIs, the built-in directives of `@xaendar/directives`, `createComponent`, the stylesheets, the code conventions, the compiler and runtime errors, the idiomatic patterns (stores, async data, forms, routing, theming, DOM work, lazy loading, server-side rendering) and the porting of Angular code. |
| `/xaendar:new-component <selector> [folder] [description]` | Scaffolds a component with `xd generate component`, and can implement it, test it and use it in a parent template. |
| `/xaendar:new-directive <selector> [custom\|structural] [folder] [description]` | Creates a custom or structural directive, and can apply it in a template. |
| `/xaendar:check [folder]` | Runs `xd build` and reports the template, stylesheet and type errors of the project. |
| `/xaendar:test [target]` | Writes and runs the specs with `xd test`: mounting with `createFixture`, inputs, outputs, providers, waiting for the effects. |
| `xaendar-reviewer` agent | Reviews components, templates, directives and stores for constructs that compile but misbehave, and for the code conventions. |
| `xaendar` LSP server | Runs `@xaendar/language-server` on `.xd.component.html` files, and on the stylesheets for the design tokens: diagnostics, completions, hover, go to definition, code actions on imports and formatting. |

## Install

```text
/plugin marketplace add https://raw.githubusercontent.com/Kaitenjo/xaendar/main/.claude-plugin/marketplace.json
/plugin install xaendar@xaendar
```

The catalog is the single file `.claude-plugin/marketplace.json`, read from its URL: the repository is not cloned. It installs `plugins/xaendar` from the tag `xaendar--v<version>` (a `git-subdir` source), so the cache holds only the plugin. `npm run update:version -- --bump=patch` (or `minor`, `major`) points it to the tag of the new version.

## Release

1. Commit every change of the plugin. Its `version` in `.claude-plugin/plugin.json` follows the one of the repository: `npm run update:version -- --bump=patch` (or `minor`, `major`; `npm run deploy` runs it) writes it with the packages.
2. `npm run release:claude-plugin` from the repository root: it rebuilds the server, validates the manifests, the skills and the agent, stops if the rebuilt server differs from the committed one (commit it, then run it again), and pushes the tag `xaendar--v<version>`.
3. `git push`, which publishes the catalog pointing to the new tag: users get the new version with `/plugin marketplace update xaendar`, or automatically when auto-update is on.

## Language server

The server is bundled in `server/server.cjs` by `npm run build:claude-plugin` from the repository root, with the licenses of the packages it holds beside it, in `server/THIRD-PARTY-NOTICES.txt`. Rebuild it after every change to `packages/language-server`, `language-core` or `compiler`, and commit the result: a marketplace installation gets only what is in git.

TypeScript is not bundled: a bundled copy would look for its `lib.*.d.ts` files next to the bundle and would not find them. The server loads the project's own, resolved as Node resolves it from the project folder, which `.lsp.json` gives in `XAENDAR_PROJECT_DIR`: in its `node_modules` or in the ones of the folders above it, such as the root of a workspace hoisting it. One out of the project that belongs to another user, but the administrator, is never loaded: anyone can leave a `node_modules` in `/tmp`. TypeScript 7, whose package gives no API to check the templates with, does not do: in a project having it, or none, the server loads the TypeScript 6 `@xaendar/compiler`, `@xaendar/cli` or `@xaendar/build-tools` depends on. With none of them it stops with `Xaendar: no TypeScript 6 can be found from <folder>: install typescript@6 in the project, whose template checks TypeScript 7 cannot run. In a project of yarn without node_modules (PnP), set nodeLinker: node-modules in .yarnrc.yml.` So the server runs code of the project (its TypeScript, and the compiler extensions its packages and its `xaendar.json` name): use the plugin in the folders you trust.

## Updating the references

The references follow the documentation site:

| Reference | Source |
| --- | --- |
| `skills/xaendar/references/api/<package>.md` (core in `core-decorators.md` and `core.md`) | `src/docs/src/pages/reference/api/packages/<package>.data.ts` and the texts in `src/docs/src/i18n/api/en/<package>.json` (for `@xaendar/di`, also the Dependency injection guides; for `@xaendar/router` and `@xaendar/router-directives`, also the Router guide; for `@xaendar/http`, also the async data guide and the JSDoc of `packages/http/src`); for `@xaendar/directives` and `@xaendar/forms`, which have no API pages, the Directives section and the Forms pattern of the site and the JSDoc of `packages/directives/src` and `packages/forms/src` |
| `skills/xaendar/references/errors/*.md` (by stage: template, type-check, build, runtime) | `src/docs/src/pages/reference/errors/errors.data.ts` and the `errors` texts of `src/docs/src/i18n/en.json`, plus the compiler and runtime messages the site does not list yet |
| `skills/xaendar/references/template-syntax.md` | the Template syntax cheat sheet and the Templates guides |
| `skills/xaendar/references/patterns.md`, `ssr.md` | the Patterns section (its Server-side rendering pages in `ssr.md`), the Inner HTML and Component outlet pages of the Directives section, Using DOM APIs, Creating components in code, Selectors and registration |
| `skills/xaendar/references/angular.md` | the Coming from Angular page |
| `skills/xaendar/references/i18n.md` | the Internationalization page (`src/docs/src/pages/tools/internationalization`, its texts `pages.tools.internationalization` in `src/docs/src/i18n/en.json`, its example in `src/docs/src/snippets/tools/internationalization`), the `xd extract-i18n`/`import-i18n` parts of the CLI page and `.claude/rules/packages/i18n.md` |
| `skills/xaendar/references/compiler-extensions.md` | the Writing a compiler extension page (`src/docs/src/pages/tools/compiler-extensions`, its texts `pages.tools.compilerExtensions` in `src/docs/src/i18n/en.json`, its example in `src/docs/src/snippets/tools/compiler-extension`) and the Extensions section of `.claude/rules/packages/compiler.md` |
| `skills/test/SKILL.md`, and the guide parts of `skills/xaendar/references/api/testing.md` | the Testing guide (`src/docs/src/pages/tools/testing`, its texts `pages.tools.testing` in `src/docs/src/i18n/en.json`), with the API pages of `@xaendar/core/testing`, `@xaendar/router/testing` and `@xaendar/ssr/testing` |

Update them, and the skills using what changed, when the framework or the docs change.