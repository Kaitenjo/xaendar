# Changes not released yet

Each change users see, a fix, a feature or a breaking change, adds a file to `unreleased/` in the commit making it. The release (`npm run deploy`, step "Write the changelog", `schematics/src/release-changelog.ts`) writes them into `CHANGELOG.md` and into the Changelog page of the documentation, under the version it releases, then removes them. The site shows the release once it is deployed after it.

A file per change, named after it (`core-hydrate-after-mismatch.json`), so that branches made at the same time never change the same file:

```json
{
  "type": "fix",
  "packages": ["core", "ssr"],
  "en": "An element the server did not render no longer takes the attributes of the next one when it hydrates.",
  "it": "Un elemento che il server non ha renderizzato non prende più gli attributi del successivo durante l'idratazione."
}
```

- `type`: `breaking` (what worked before needs a change of the application), `feature` or `fix`. A patch releases fixes alone: with any other change here, the release asks for a minor or a major.
- `packages`: the folders under `packages/` the change is in (`core`, `ssr`, `vscode-client`…), or `claude-plugin`, each once.
- `en`, `it`: what changes for the users, in one paragraph on one line, code between single backticks (`` `@for` ``), an example that holds a backtick written another way. Written for those using the packages, not as a commit message: what they see, not how the code does it.

Changes no user sees (refactors, specs, the scripts of the repository) need none. `npm run check:changelog` checks the files, as the CI and the release do.
