---
paths:
  - "src/docs/**"
  - "packages/*/src/public-api.ts"
---

# Documentation site (`src/docs`)

Written in Xaendar: a separate npm project whose `tsconfig.json` `paths` point at the packages' sources and whose scripts run the CLI from its sources (`npm run xd …`). `start`, `build` and `prerender` first check (report, never fail) the demos and the framework comparison: `demos/` and `comparison/` hold their own npm projects, built into the uncommitted `public/demos`, `public/comparison` by `npm run build:demos` / `build:comparison` (see their `README.md`). Paths below are under `src/docs/src`.

- **Live examples**: `examples/**`, shown with their exact source via `?raw` globs (`core/sources`).
- **Snippets** (shown, not run): TypeScript ones are `SourceFile` constants (`{ name, lang, code }`) exported by the `<page>.snippets.ts` next to the page, used as `<docs-code snippet="{NAME}" />`; other languages (HTML, compiler output, JSON, shell) are files in `snippets/`, referenced by path.
- **Texts**: pages are bilingual, one template per page, texts (HTML strings) in `i18n/en.json` and `it.json`, which have the same keys (`i18n/messages.spec.ts`), loaded on demand by browser and server (`core/i18n/i18n.ts`). Plain text is interpolated: `<h2>{ t(translations(), 'pages.…') }</h2>` (`translate` of `core/i18n/i18n.utils.ts` as `t`). Text with markup or entities in either language uses `@@htmlTranslation(key="pages.…")`: an interpolation shows markup as text.
- **API reference**: one page (`pages/reference/api-symbol`) renders every symbol at `#/<lang>/reference/api/<package path>/<Name>`, from `pages/reference/api/packages/<package>.data.ts`; texts in `i18n/api/<lang>/<package>.json` (rendered with `@@html`), examples in `<package>.snippets.ts` and `snippets/api/<package>/`. `api.data.spec.ts` fails when an export of a documented package (`_` helpers excluded) has no page, the languages differ, or a link targets a missing symbol: **a new export needs its page**. `@xaendar/directives` and `@xaendar/forms` have no API pages: they are documented in the Directives section and the Forms pattern.
- Deployed only by `.github/workflows/docs.yml`, when the owner asks (`release.md`).
