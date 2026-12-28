# Security

Xaendar takes security as a property to be attacked, not to be declared. Before version 1.6.0, on 25 and 26 December 2026, we spent two rounds trying to break our own packages: the browser runtime, the server rendering, the compiler, the CLI, the editor and the way the packages are published. This page says what we tried, what held, what did not, and what we have not tried.

**What it covers.** Version 1.6.0. The attacks ran on its code before the release, and all the weaknesses below were fixed in it.

**What it is not.** The project tested itself: this is no audit by a third party, and no list of attacks proves that a weakness does not exist.

## Reporting a vulnerability

Report it privately with [GitHub's form](https://github.com/Kaitenjo/xaendar/security/advisories/new), never in a public issue: only the maintainers read it, and the fix is prepared there before anything is published. Say which package and version it is in, how to reproduce it, and what an attacker gets from it. The fix goes into the next release.

## What we hold ourselves to

1. **Safe without configuration.** Text is escaped, dangerous URLs are removed, HTML is sanitized. Turning a protection off takes an explicit choice, such as `trustHtml()`.
2. **The same answer on the server and in the browser.** What one refuses, the other refuses.
3. **Refuse rather than guess.** What cannot be proven safe is a build error or is left out.
4. **Hostile input costs its size, not more.** Data from a user must not stop a server or freeze a page.
5. **Every weakness fixed in the packages leaves a test behind.**

## Attacks that were run, and held

"Held" means that no script ran, no file or secret leaked and no process stopped, unless the row says otherwise. A few of these areas also had a weakness of another kind: those are in [What did not hold](#what-did-not-hold-and-was-fixed).

### In the browser

Run in Chromium, on applications built for production.

| Attack | How | Result |
| --- | --- | --- |
| XSS through data | 28 payloads on 4 routes, before and after the hydration: text, attributes, `<textarea>`, `<title>`, SVG, links, component inputs, page state, streamed parts | No script ran |
| XSS through the head of the page | 180 loads with a hostile title, metas, links and JSON-LD | No script ran |
| Dangerous URLs | `javascript:` with changed case, tabs and control characters, `data:text/html`, in links, forms and frames | Removed |
| HTML from a user (`@@innerHtml`) | 598,200 random documents in 10 contexts, each parsed twice to look for mutations | No script ran. One way around `trustedOrigins`, with options that keep frames, now fixed |
| Framework markup forged in user HTML | 18 payloads: hydration marks, streaming templates, declarative shadow roots, slots | All removed, with the same result on the server |
| CSS injection | 13,064 rules made of hostile fragments, and 14 payloads through styles and classes | None left its own declaration |
| Bypassing a strict CSP with Trusted Types | Streaming, `@await`, `@defer`, portals, animations and virtual rows under `'nonce' 'strict-dynamic'` | No violation, no `unsafe-inline`, no `eval` |
| Reaching a guarded page | 16 spellings of its URL (encoded, case, dot segments, double slashes) and 3 races between slow guards | The page never showed |
| Leaving the site through the router | `javascript:`, `data:`, `blob:`, `user@host` and other origins given to `navigate()` | Refused |
| Hostile lists | `@for` over `__proto__`, duplicate, null and comment-breaking keys | Rendered and hydrated correctly |
| Freezing the page | 47 hostile patterns in the sanitizer, up to 80,000 repetitions | Time grows with the size only |

### On the server

Run against the `server.ts` that `xd new --ssr` generates.

| Attack | How | Result |
| --- | --- | --- |
| Open redirects and header injection | 35 variants over the two rounds: `//`, `/\`, encoded slashes, line breaks, `javascript:` | None left the site, no header was injected |
| Bypassing a guard | 12 shapes of a protected URL | None reached the page |
| Reading files | Encoded `../`, `%5c`, null bytes and `__proto__` on the static files | Nothing exposed |
| Mixing two users | 600 interleaved requests with different cookies | Each received its own data only |
| Stealing cookies through an API | An API redirecting to another site | `Cookie` and `Authorization` do not follow |
| Forged `Host` header | On a site with `ssr.origin` set | It changes neither the canonical URL nor the server's own requests |
| Request smuggling and malformed requests | 19 raw requests: conflicting lengths, `CONNECT`, bad URLs | The server stayed up |
| Exhausting the server | 12,000 different URLs, 2,500 pages kept waiting, 1,120 streams cut half-way | Memory stayed flat, waiting pages ended at their 10 s limit |
| Slow patterns | Sanitizer, URLs, languages and styles on up to 320,000 repeated tokens | Time grows with the size only |
| Errors on purpose | Exceptions in effects and timers, components nested without end | At most a 500 for that page |

### In the compiler, the CLI and the publishing

| Attack | How | Result |
| --- | --- | --- |
| Code injection through a template | 60,000 random templates, for the browser and the server | None broke out of the generated code |
| Code injection through a translation | 20,000 random translations with backticks, `${`, backslashes and separators | Each gave back its exact text |
| Exhausting the compiler | 29 hostile shapes at 20,000 repetitions | About half a second at most |
| XML attacks in XLIFF | External entities, entity expansion, 200,000 references | Entities refused, 0.3 s at most |
| Escaping the folder | 13 hostile names to `xd generate`, 18 hostile routes to `xd prerender` | Nothing written outside |
| Injecting shell commands | Separators, substitutions and extra options in `xd update <version>` | Refused before the shell |
| Attacking the dev server from another site | DNS rebinding, cross-origin reads, hijacking the reload WebSocket, on `xd start` and Storybook | Refused |
| Reading private files of a build | 14 paths aimed at the server bundle, `package.json` and `.env` | Nothing exposed |
| Secrets in the packages | The contents of the 24 npm packages, the whole Git history, a production bundle | None found |
| Tampered dependencies | Every lockfile | All from npmjs, with integrity hashes |

### Checked by reading the code only

These look sound, but no attack was run: messages between the page and the devtools, the browser extension, the scope of the service worker, unknown component inputs, forged trusted values, and editor hovers.

## What did not hold, and was fixed

We found 18 weaknesses. None is in 1.6.0: all were fixed before it. Two were serious.

| Severity | Weakness | Now |
| --- | --- | --- |
| High | A request nobody awaited could stop the rendering server | The error is reported and the server goes on |
| High, development only | The dev server could read files outside the project | Only the templates and styles of its components |
| Medium | Opening a template could run code named by a folder that was not opened | Only the folders opened may run extensions |
| Medium | A translation could give a link a dangerous URL | The build fails |
| Medium | Rendered pages had no `Cache-Control`, so a shared cache could keep them | `private, no-cache` by default |
| Medium | Links could leave the site when the page's own path started with `//` | They stay on the site |
| Medium | A guard was not asked again when only a route parameter changed | It is asked again |
| Medium | Visitors who never read their answer could fill the server's memory | They are closed within two minutes |
| Medium | A wrong `ssr.outDir` could make the build delete sources | Refused |
| Low | Clicks before the hydration could submit twice | Replayed one at a time, none on a disabled control |
| Low | Going back after a logout could show a guarded page again | Sent with `no-store` |
| Low | A form with a field named like a DOM method could leave the page before the hydration | It is held as any other |
| Low | A link in user HTML could give the page it opens control over the tab | `noopener` is enforced |
| Low | The sanitizer missed one spelling of the backslash | Recognized |
| Low | The server kept rendering for visitors who had left | It stops at once |
| Low | Control characters in a catalog reached the terminal | Refused or escaped |
| Low | A hostile stylesheet could exhaust or stall the editor | Bounded, in linear time |
| Low | The editor skills could have run a stranger's npm package | They never download one |

## What we did not test

- Firefox, Safari, Windows and macOS.
- A real session of VS Code, or of the browser extension.
- The real back/forward cache of browsers, which our tools disable.
- The Angular and Vue wrappers, which were only read.
- Sessions lasting hours.

## What stays with the application

No framework can decide these for you:

- **Authorization belongs to the server.** A guard in the browser decides what is shown, not who may read the data.
- **Cross-site request forgery.** There is no built-in token. JSON bodies make browsers ask first, but an API using cookies needs `SameSite` and a token of its own.
- **Values in API paths.** Route parameters are decoded: pass them through `encodeURIComponent()`.
- **What you declare trusted.** `trustHtml()` and its siblings turn the checks off for that value.
- **The locale on the server.** Without the locale of the page, `setLocale()` changes the one of every request being rendered: give each page its own.
- **Error messages.** The message of a failed `resource` with a key is sent to the page: keep internal details out of it.
- **Custom headers.** `fetch` drops `Authorization` when an API redirects to another site, but not headers such as `X-Api-Key`.
- **Classes in user HTML.** The sanitizer keeps `class`: with utility CSS, user HTML could cover the page.
- **Compiler extensions run code** during the build, as Vite plugins do: install them with the same care.

## What keeps it true

Two suites run on every pull request.

**The attacks themselves**, in [`attacks/`](attacks/README.md): 43 of them, run against the packages as they are published, on an application created with `xd new --ssr` and built for production. Anybody can run them again:

```bash
npm ci --ignore-scripts
npm run build:schematics && npm run build:projects
(cd attacks && npm ci --ignore-scripts && npx playwright install chromium)
npm run test:attacks
```

- Each attack first checks that its way in is open, so that it cannot pass by attacking nothing. To check the suite itself we took 31 protections out of a copy of the packages and of the generated server: 29 made an attack get through, and without the other two a second protection still stopped it. Not every attack was checked this way.
- It uses fewer random inputs than the rounds in the tables, to end in about three minutes. `--rounds` and `--seed` give it more, and others.
- A few attacks of the tables were run by hand only: Storybook's development server and the search for secrets in the Git history.

It paid for itself at once: while we wrote it, it found a case the two rounds had missed. A visitor leaving within a few milliseconds, while the server still looked for the page among its files, had the page rendered for nobody. It is fixed, and the attack now leaves that way too.

**The tests of the packages**: more than 13,000, with every line and branch covered, including the ones written for the weaknesses above. Some places to start from:

- URLs and HTML: [`url-sanitizer`](packages/directives/src/utils/url-sanitizer/url-sanitizer.utils.spec.ts), [`html-sanitizer`](packages/directives/src/utils/html-sanitizer/html-sanitizer.utils.spec.ts), [`security`](packages/core/src/utils/security/security.util.spec.ts)
- Escaping on the server: [`escape`](packages/ssr/src/utils/escape/escape.util.spec.ts)
- Guards and responses: [`router.guards`](packages/router/src/models/router/router.guards.spec.ts), [`router.server`](packages/router/src/models/router/router.server.spec.ts)
- The generated server: [`server-ts`](packages/cli/src/commands/new/templates/server-ts/server-ts.spec.ts)
- The dev server and the editor: [`load`](packages/build-tools/src/lib/plugin/load/load.spec.ts), [`project-extensions`](packages/language-server/src/lib/project-extensions/project-extensions.spec.ts)

```bash
npm run test:coverage
```
