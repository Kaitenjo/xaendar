---
paths:
  - "packages/*/src/**"
  - "src/docs/src/i18n/**"
  - "src/docs/src/pages/**"
  - ".claude/rules/typescript.md"
  - "plugins/xaendar/**"
---

# Claude Code plugin

`plugins/xaendar` (listed by `.claude-plugin/marketplace.json`) teaches Claude to write applications with Xaendar. When a change alters what users see (a public API, a template construct, a message, a CLI command, the build, the styles, a built-in directive) or a code convention, update in the same task:

- `skills/xaendar/SKILL.md` and the reference involved (`references/api/<package>.md`, `errors/<stage>.md`, `template-syntax.md`, `patterns.md`, `ssr.md`, `compiler-extensions.md`, `angular.md`; their sources are listed in `plugins/xaendar/README.md`). `@xaendar/directives` and `@xaendar/forms` exports go in `api/directives.md` and `api/forms.md`: the site has no API pages for them. A new reference file or a renamed one is listed in the References of `SKILL.md`.
- The skills relying on it (`skills/check`, `new-component`, `new-directive`, `test`). A new pitfall goes in `agents/xaendar-reviewer.md`; a new convention in the Code conventions of `SKILL.md`, which the reviewer checks.

After a change to `packages/language-server`, `language-core`, `design-tokens` or `compiler`, rebuild the bundled server (`npm run build:claude-plugin`) and commit `server/server.cjs` with the `THIRD-PARTY-NOTICES.txt` beside it (the licenses of the packages it holds): CI and the release check them (`npm run check:claude-plugin`) and fail when they are not the ones the sources build. `npm run release:claude-plugin` validates the plugin and pushes its tag (see the plugin's `README.md`).
- A command of the CLI is `npx --no xd …`, never `npx xd …`, in the texts and in `allowed-tools`: the package named `xd` on npm is someone else's, which npx downloads without asking (no terminal) when `@xaendar/cli` is not installed.
