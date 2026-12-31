# Attacks

The attacks of [`SECURITY.md`](../SECURITY.md), run against the packages as they are published. CI runs them on every
pull request.

- `verify.mjs` creates an application with `xd new --ssr`, builds it for production with the packages of `dist/@xaendar`,
  starts the `server.ts` it was given, and runs the attacks one after the other.
- `server.mjs`, `browser.mjs` (Chromium), `tools.mjs` (compiler, CLI, development server, editor, packages): one function
  for each attack, by its name in `SECURITY.md`.
- `app`: the pages attacked, copied over the application.
- `lib`: the programs, the network, the API the pages ask, an application usable offline, the editor and its extension, what a program takes
  of the machine, the random numbers.

```bash
npm ci --ignore-scripts                    # the dependencies, once
npm run build:schematics                   # what builds the packages, once
npm run build:projects                     # the packages, first and after each change of theirs
(cd attacks && npm ci --ignore-scripts && npx playwright install chromium)   # the browser, once
npm run test:attacks                       # every attack, in a few minutes
node attacks/verify.mjs browser            # one group: server, browser or tools
node attacks/verify.mjs --only=guard       # the attacks whose name holds a text
node attacks/verify.mjs --seed=7 --rounds=20   # other random inputs, and twenty times as many
node attacks/verify.mjs --skip-build       # with the application of the run before
```

The random attacks start from a seed, written at the end of the run: the same seed gives the same inputs.

The attacks stay on this machine: the browser reaches no other host.

Only root can leave files of another user above a project: run by anyone else, the attack on the folder opened in the
editor does not try them, and says so.

## Adding an attack

- Add it to its group, with the page it needs in `app` and its row in `SECURITY.md`.
- Make sure it can fail. Each one checks that its way in is open (the script it injects does run where nothing stops it,
  the API was really asked, the page shows a harmless text), and that the attack got nothing. Before committing it, take
  the protection out of the copy in `attacks/node_modules/@xaendar`, or out of `attacks/dist/target/server.ts`, build
  `attacks/dist/target` again, and see it fail with `--skip-build`.
- A weakness it finds is fixed with a spec in its package: this suite is slower and covers less.
