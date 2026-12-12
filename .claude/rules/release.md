---
paths:
  - "schematics/**"
  - ".github/**"
  - "vite-config.ts"
  - "packages/*/package.json"
  - "packages/*/vite.config.ts"
---

# Build, CI and release

Driven from `schematics/` (its own TS project, `npm run build:schematics`): `packages/*/package.json` have no scripts.

```bash
npm run build:projects      # each package into dist/@xaendar/<name> by "xaendar.target": Vite (browser), tsup (node,
                            # with declarations unless "xaendar.dts" is false), `xd build` for a "xaendar.library"
                            # (directives, forms: with their manifest; built in a workspace of their own, then moved)
npm run typecheck:projects  # each package with its tsconfig.typecheck.json
npm run check:dependencies  # depcheck across packages: a dependency no file imports itself is removed (the peers
                            # of an imported package do not count, its @types/<name> does; the bin/ folder at the root
                            # of a package, the unpublished launcher, is left out)
npm run check:claude-plugin # the committed server of the Claude plugin is the one the sources build
npm run deploy              # a release (normally run by release.yml, see below)
```

- `npm run deploy` (`schematics/src/deploy.ts`) runs each step in its own process, stopping at the first failure: check where the release starts from (`check-release`: `main`, a clean working tree, where a new file git does not ignore counts as a change since `commit --all` leaves it out while the build reads it; with `--bump=none` the commit its tag `xaendar--v<version>` names, else `Release <version>` at `HEAD`, or a tree changing only the release files when it stopped before its commit, every version `update-version` writes being the release's) → check extension token → check dependencies → check the plugin's server (`check:claude-plugin`: `server.cjs` built again into a temporary folder and compared with the committed one) → typecheck specs → tests → typecheck:projects → update version → `npm i --ignore-scripts` (lockfile) → build:projects → pack → commit and push `Release <version>` → tag `xaendar--v<version>` on it and push → publish (each package after its `@xaendar/*` dependencies and peers, so every version on npm installs at any moment) → publish extension. So a version on npm always has its commit and tag. `--bump=patch|minor|major` (default patch; any other argument, one given twice, or `npm run deploy --bump=…` without `--`, stops it); `--skip-checks` leaves out the checks the `checks` job of `release.yml` ran on the same commit (plugin's server, typecheck specs, tests, typecheck:projects), keeping `check-release`, the extension token and `check-dependencies`, whose fixes go into the release commit; `--bump=none` finishes a release stopped halfway (no new version, no install unless the lockfile lags behind the version; commit and tag already made are not made again but pushed, in case the push failed, a tag only `origin` holds being fetched; a tag already made naming another commit than `HEAD` stops it, with a bump too; packages and extension already published are skipped). `update:version` also bumps the exact peers (`@xaendar/core` of `ssr`) and the plugin's version and tag.
- A browser package's `vite.config.ts` calls `getViteConfig(name, dirName, options)` of the root `vite-config.ts`: ESM build of `src/public-api.ts` plus `secondaryEntryPoints` (core's `signals`/`testing`, ssr's `dom`), `.d.ts` bundled by `vite-plugin-dts` with cross-package imports rewritten to `@xaendar/*` and each entry importing from the others the declarations it would copy (`importFromEntryPoint`, texts compared with `normalizeNames`: a copy of a nominal class is a type of its own, and `createFixture(MyComponent)` failed with the published packages), a trimmed `package.json` and the `README.md`. The `declare global` of `@xaendar/signals` (`Signal`) is included in every package to type-check it but removed from the declarations of all but signals: two packages declaring it give TypeScript duplicate identifiers. Each package's `package.json` has a `repository` (with `directory`) copied into the published one, which npm checks against the workflow.

## GitHub Actions

- `ci.yml`, on every push to `main` and pull request, on Linux: lint, type-checks, tests with coverage, `check:claude-plugin`, docs specs and builds. Schematics and tests must work on Linux as on Windows: no `cmd.exe`, no `node:path/win32`, no branch covered on one system only.
- `release.yml`, started by hand (only when the owner asks: `gh workflow run release.yml -f bump=…`), runs on `main` in two jobs, both guarded by `if: github.ref == 'refs/heads/main'`: `checks` (`contents: read`, no environment nor secret, checkout without persisted credentials: `npm ci --ignore-scripts`, build:schematics, lint, `check:claude-plugin`, typecheck specs, tests, typecheck:projects), then `release` (`needs: checks`, the `release` environment, `contents: write` and `id-token: write`), running `npm run deploy -- --bump=… --skip-checks` on the same commit. The `if` is in the workflow file, which a branch can change: the owner must restrict the `release` environment to the `main` branch in the repository settings (Environments → release → Deployment branches and tags), the only guard a workflow file on another branch cannot remove (it keeps the Cloudflare secrets of `docs.yml` too). npm and the VS Code Marketplace authenticate through trusted publishing (OIDC, `id-token: write`, no token: `publish.ts` skips `npm whoami` there, `publish-extension.ts` runs `vsce publish --oidc`, from the `@vscode/vsce` the lockfile pins, never `npx --yes`; `VSCE_PAT` only for a release from a computer). Commit and tag are made in the owner's name. After a successful release it runs `docs.yml`. What runs in these jobs is pinned: npm and Wrangler to an exact version, `vsce` by the lockfile.
- `docs.yml` deploys the tip of `main`: builds the demos, the framework comparison and the prerendered site (`src/docs/dist/client`), then `wrangler deploy` to the Cloudflare Worker `xaendar-docs` (`src/docs/wrangler.jsonc`; secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` of `release`). The Worker has no Git integration: no push or pull request deploys it. For a docs-only fix it is started by hand (`gh workflow run docs.yml`), only when the owner asks.
