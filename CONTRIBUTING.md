# Contributing to Xaendar

Bug reports and pull requests are welcome. For a new feature or a change of an API, open an issue first: [`ROADMAP.md`](ROADMAP.md) tells what is planned, and what was left out on purpose. A vulnerability goes to [GitHub's private form](https://github.com/Kaitenjo/xaendar/security/advisories/new), never to an issue nor a pull request.

## Run it

You need Node 22 (from 22.18), 24 (from 24.11), or 26 and later, and npm 12.

```bash
npm ci --ignore-scripts                     # the dependencies of the monorepo
npm ci --ignore-scripts --prefix src/docs   # the ones of the documentation site
npm test                                    # type-checks the specs and runs them
npm run test:coverage                       # what the CI runs: 100% of the code of the packages covered
npm run lint
npm start                                   # the documentation site on http://localhost:4200, built by the CLI of the sources
```

`npx vitest run packages/core/src/utils/context` runs the specs of a folder. On Windows turn on the Developer Mode first: a few specs create links to files, which need it.

Each package is in `packages/`, its specs beside the sources. [`CLAUDE.md`](CLAUDE.md) tells what each package does and lists the other commands; `.claude/rules/` tells how each one is made and why, and the rules of the code, the specs and the documentation: read the ones of what you change.

## Send a change

1. Start a branch from `main`. One commit per change, whose subject says which packages it touches: `@xaendar/core, ssr - Fix: Hydrate the text of an empty element` (`Feature`, `Fix`, `Refactor` or `Chore`; the title alone for what is out of `packages/` and `src/docs`).
2. Add a spec that fails without the change.
3. Update the documentation that is no longer true, in English and in Italian (`src/docs/src/i18n`).
4. When users see the change, add its file to `changelog/unreleased`, as [`changelog/README.md`](changelog/README.md) describes. If you do not write Italian, say so in the pull request: we translate it.
5. Open the pull request. The CI runs the lint, the types, the specs, the builds and the attacks of [`SECURITY.md`](SECURITY.md) on it.

Every commit of `main` is made by the maintainer: a pull request accepted is committed again there, with the changes you wrote. What you send is released under the [MIT license](LICENSE).

By taking part you follow the [code of conduct](CODE_OF_CONDUCT.md).
