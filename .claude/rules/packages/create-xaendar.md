---
paths:
  - "packages/create-xaendar/**"
---

# create-xaendar

What `npm create xaendar my-app` runs (`pnpm create`, `yarn create` and `bun create` too): the program of the CLI, `@xaendar/cli/xd`, with `new` before the arguments. Whatever a new project needs goes in `xd new`, never here.

- Its name has no scope, as `npm create <name>` runs `create-<name>`: the scripts of the release read the names from the `package.json`, never from the folder (`release-changelog` names it by itself).
- It is published at every release, at the version of the others: npx keeps a package it ran, so an old `create-xaendar` would keep an old CLI.
- `check-install` creates its application with it.
