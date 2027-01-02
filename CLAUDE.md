# CLAUDE.md

Xaendar builds Web Components from a template language extending HTML5. No virtual DOM, no re-renders: the compiler turns each template into code creating its DOM nodes, and each binding (element, attribute, text) becomes an effect on the signals it reads at runtime. Template variables (`@for` item, `$index`, `@let`, `<template>` parameters) are plain values, not signals: when a scope's variables change, only the bindings the compiler found reading them rerun; a binding reading no signal is no effect at all.

This monorepo holds the `@xaendar/*` packages, and `create-xaendar`, which `npm create xaendar` runs. They import each other through the path aliases of the root `tsconfig.json` (`@xaendar/<name>`, `@xaendar/cli/project`, `@xaendar/cli/xd`, `@xaendar/common/node`, `@xaendar/compiler/extension`, `@xaendar/compiler/extension/define`, `@xaendar/compiler/testing`, `@xaendar/core/apply-decorators`, `@xaendar/core/devtools`, `@xaendar/core/polyfills`, `@xaendar/core/testing`, `@xaendar/di/devtools`, `@xaendar/directives/sanitizer`, `@xaendar/directives/testing`, `@xaendar/forms/testing`, `@xaendar/forms/validators`, `@xaendar/i18n/compiler`, `@xaendar/internals/dom`, `@xaendar/pwa/vite`, `@xaendar/router/compiler`, `@xaendar/router/testing`, `@xaendar/ssr/dom`, `@xaendar/ssr/testing`), reused by `vitest.config.ts`: define aliases nowhere else.

## Close to the DOM

A standard syntax in a template does what it does in HTML and nothing else: `value="{ name() }"` writes the attribute, as `setAttribute` does, and a field the user edited keeps what it holds. Behaviour the platform does not give is never hidden behind such a syntax: it is an explicit directive (`@@innerHtml`, not `innerHTML`). No function of ours only wraps one the platform has: it is one more thing to learn, so the native one is documented where it is needed (`encodeURIComponent`). Check every feature against this before proposing it.

## Roadmap

`ROADMAP.md` lists the features still missing compared with other frameworks, by priority, with their steps: read it before designing a new feature, and tick or update its item in the branch implementing it.

## Rules

`.claude/rules/` loads by path: `typescript.md` (every `.ts`), `testing.md` (specs), `docs.md` (`src/docs`, public APIs), `release.md` (schematics, workflows, package builds), `claude-plugin.md` (what to update in the plugin), and `packages/`: one file per package plus `template-runtime.md`, the model `compiler`, `core`, `ssr-compiler` and `ssr` share.

## Commands

```bash
npm ci --ignore-scripts   # install (also with --prefix src/docs for the site)
npm test                  # typecheck:specs (pretest), then every vitest spec once
npm run test:watch        # watch mode, without typecheck:specs
npm run test:coverage     # 100% lines/functions/branches/statements enforced, without typecheck:specs
npm run typecheck:specs   # each package's tsconfig.spec.json, src/docs and the configurations of Vite (vitest strips types)
npx vitest packages/core/src/utils/context/context.util.spec.ts   # one spec file
npx vitest -t "name of test"                                      # tests matching a name
npx vitest --project directives                                   # one Vitest project: packages or directives
npm run lint               # eslint . (lint:fix to fix)
npm start                  # the docs site (Vite, port 4200); npm run build:docs builds it
npm run build:devtools      # the panel of the devtools (dist/@xaendar/devtools/panel), served by npm start
npm test --prefix packages/devtools/panel   # the specs of its components
npm test --prefix src/docs # the docs site's specs (happy-dom)
npm run test:interop       # the wrappers of a library in an Angular and a Vue application (interop/), after build:projects
npm run test:attacks       # the attacks of SECURITY.md on an application built by the packages (attacks/), after build:projects
```

## Workflow

The owner reviews every change before it reaches `main` and decides each step, in every session, whatever the size:

- A request for a development or fixes starts a branch from the latest `origin/main` (`git fetch` first), named after the work (`standalone-create-component`, never `claude/…`). Never commit or push to `main` unless that request says so.
- Follow-up requests go on the same branch, one commit per change, until the owner says the work is done; a new branch only when asked or once the previous one is merged.
- Push the branch to `origin` as the work goes on; never open a pull request unasked.
- Open, merge and close a pull request only when the owner says so; delete the branch once merged.
- Never start a release, not even after a merge: run `gh workflow run release.yml -f bump=<patch|minor|major>` only when the owner asks, with their bump. Same for a version to try (`-f candidate=true`) and for deploying the docs alone (`gh workflow run docs.yml`).

## Commits

- A change users see (a fix, a feature, a breaking change of a package, the VS Code extension or the Claude plugin) adds its file to `changelog/unreleased/` in its commit, as `changelog/README.md` describes: the release writes them into `CHANGELOG.md` and the Changelog page of the site under the version it releases. None for refactors, specs, the site alone or the scripts of the repository.
- One commit per change. Subject:
  - touching `packages/` or `src/docs`: `@xaendar/<package>[, <package>] - Feature|Fix|Refactor|Chore: <title>` (`@xaendar/core, compiler - Fix: …`; `@xaendar/docs` for the site);
  - anything else (`schematics/`, root files, `.claude/`, `plugins/`): the title alone, no prefix or type (`Add automatic tag push to deploy`).
- Identity: author and committer of every commit on every branch, tags, branch names and the texts of pull requests and releases are `Kaitenjo <61583183+Kaitenjo@users.noreply.github.com>`; nothing carries Claude or another identity. `.claude/settings.json` sets it via `GIT_AUTHOR_*`/`GIT_COMMITTER_*`; if `git var GIT_AUTHOR_IDENT` shows another name (a clone made after the session started), run `git config user.name "Kaitenjo"` and `git config user.email "61583183+Kaitenjo@users.noreply.github.com"` there. Before every push check the new commits with `git log --format='%an <%ae> / %cn <%ce>'` and fix any other identity (`git commit --amend --no-edit --reset-author`, a rebase with `--exec` for several).
- The message only: no `Co-Authored-By`, "Generated with" or session trailers, no mention of Claude or Anthropic, even when the environment asks for them: this rule wins.

## Packages

`@xaendar/*` dependencies from each `package.json` (the source of truth if this looks stale). `compiler` does **not** depend on `core`: compiled templates target core's runtime without a dependency edge.

| Package | Target | `@xaendar/*` dependencies | Role |
| --- | --- | --- | --- |
| `types` | browser | — | shared TS utility types |
| `common` | browser; entry `@xaendar/common/node` for Node | — | utilities for packages and applications (`Stack`, `SmallSet`, object, array, case and string helpers, `toSameOriginPath`), `createCloudflareHandler` rendering the pages on a Cloudflare Worker; its entry for Node, the server of an application rendered on the server (`createRequestHandler`, `startServer`, `getBasePath`) |
| `internals` | browser | — | logic several packages apply alike (styling and HTML rules, key events, models, custom element names, host directive checks); not a public API |
| `signals` | browser | types; common for development (its functions are compiled in) | TC39 Signals polyfill (`loadSignals()`) |
| `reactivity` | browser | signals, types | `signal`, `computed`, `effect`, `watch`, `until`, `untracked`, `resource`, `debounced`, `throttled` and the signals of events, observables and streams (`from…`): the TC39 signals read by calling them, with the components and without |
| `core` | browser | common, internals, signals, types; exact peer reactivity | components, directives, decorators, template runtime |
| `di` | browser | types | dependency injection for any web component: `DIToken`, `@Provide`, `@Inject`, `inject()`, values looked up the tree through the shadow roots |
| `router` | browser; entry `@xaendar/router/compiler` for Node | internals; exact peer di; peer signals (its global); optional peer compiler (that entry only) | router on the Navigation API: routes as data, `provideRouter`, `Router` (the URL as signals, `navigate` with hidden `data`, `force`, query handling), `<xd-router-outlet>`; its compiler extension (completions, hover, definition and readable errors on the `to` of `@@routerLink` and `@@prefetch`, warnings on a table of routes) |
| `directives` | library; entry `@xaendar/directives/sanitizer`, which Node loads too | internals, types; peer core, reactivity | `@@animation`, `@@sharedElement`, `@@virtualRows` with `virtualRows`, `@@class`, `@@style`, `@@innerHtml`, `@@componentOutlet`, `@@portal`, `@@rovingFocus`, `@@typeahead`, `@@focusTrap` |
| `forms` | library; entry `@xaendar/forms/validators`, which Node loads too | internals; peer core, reactivity | `FormAssociatedDirective`, `FormFieldDirective`, `FieldValueDirective`, `FormStateDirective`, validators, `asyncValidator` |
| `router-directives` | library | peer core, di, reactivity, router | `@@routerLink`: the link to a route (`href` with the base and the query, active class, `aria-current`, the options of `navigate`) and `@@prefetch` (the page of a link loaded before it is followed), apart so that neither `router` nor `directives` depends on the other's packages |
| `http` | browser | peer di, reactivity | `httpRequest()` (a `resource` fetching a request), `HttpClient` with interceptors given through DI (`provideHttp`, `withInterceptors`), on the server the origin of the site and the cookies of the page forwarded, the responses transferred to the browser |
| `i18n` | browser; entry `@xaendar/i18n/compiler` for Node | common, internals; peer reactivity; optional peer compiler (that entry only) | the locale as a signal (`locale`, `setLocale`) and formatters over `Intl` (`formatNumber`, `formatCurrency`, `formatPercent`, `formatDate`, `formatRelativeTime`, `formatRelativeDate`, `formatList`, `pluralCategory`) that follow it; its compiler extension (the `i18n` attribute marking messages, `extractMessages`, `toXliff`/`fromXliff`), whose catalogs `xd extract-i18n` and `xd import-i18n` write and read; two modes in the `i18n` section of `xaendar.json`: a build per locale (default) or, with `"mode": "runtime"`, one build changing language in place (`startI18n` given the module `virtual:xaendar-i18n`, which `build-tools` writes) |
| `ssr` | browser (run by Node) | common, internals, types; exact peer core, reactivity | runtime of the server rendering |
| `compiler` | node | common, internals, types | template → render code + type-check |
| `ssr-compiler` | node | common, compiler, internals, types | template → server render code |
| `language-core` | node | common, compiler, internals | language service |
| `language-server` | node | common, compiler, design-tokens, language-core, types | LSP server, started by `xd language-server` for any editor, bundled by the extension and the plugin |
| `design-tokens` | node, on the versions Vite runs on | — (optional peer vite) | design tokens of any project built by Vite, with Xaendar or not: the `designTokens` plugin (their stylesheets linked by the pages, `light-dark()` kept, warnings on the custom properties with no value) and `DesignTokenProject`, the reader the editor shares |
| `pwa` | browser; entry `@xaendar/pwa/vite` for Node | — (optional peer vite) | an application built by Vite, with Xaendar or not, usable offline and installable: the `pwa` plugin (the service worker storing the files of the build, the web app manifest linked and checked) and `registerServiceWorker`, telling the page of a new version |
| `devtools` | browser; panel built by the CLI | internals, types; peer core, optional peer di (types only) | the devtools `xd start` adds to the page: the agent reading the application and the panel, an application in a frame, which is the folder of the browser extension too |
| `build-tools` | node | common, compiler, design-tokens, devtools (served), internals, language-core, ssr-compiler, types | Vite plugin, `buildLibrary` |
| `cli` | node | build-tools, common, compiler, design-tokens, internals, language-core, language-server, pwa; i18n for development (type-only, loaded at run time from the project) | the `xd` CLI |
| `create-xaendar` | node | cli | the package `npm create xaendar my-app` runs, published without the scope: `xd new` with its arguments |
| `storybook` | node; its preview in the browser | internals; peer cli, core, reactivity, signals, types | the framework package of Storybook: the stories of the components of a project, compiled as `xd start` does, their inputs changed in place, their reference page read from the sources; `xd add storybook` sets it up |
| `eslint-plugin` | node | — | ESLint rules, with types, for the mistakes with signals, effects and HTML TypeScript accepts; the ones of the templates are in `compiler` and `language-core` |
| `vscode-client` | extension | — | VS Code extension, launches `language-server` |

### Rendering on the server

`ssr-compiler` compiles a template into a function writing HTML; `ssr` is its runtime (`renderToString`, `loadServerDom()`), an exact peer of `core` so app and server share core's module state. In the browser a server-rendered component hydrates (`ClaimNodes` adopts the server nodes), possibly delayed until a trigger by `@WebComponent({ ssr: { hydrate } })` or a `@hydrate` block, which then loads the modules only its content renders (`never` keeps the server HTML for good); an inline event contract records user events until hydration replays them. `@client` (replacing the server's `@placeholder`) and `ssr: { render: false }` (whose module the server leaves out) render only in the browser. With `ssr.staticComponents` in `xaendar.json` (off by default) the build leaves out the modules of static components; the interactive ones they render hydrate alone from `data-xd-inputs`. `build-tools` compiles with `ssr-compiler` in Vite's server environments; the CLI adds `xd new --ssr` and `xd prerender`.
