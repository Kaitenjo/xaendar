# Security

Xaendar takes security as a property to be attacked, not to be declared. Before version 1.6.0, from 25 to 31 December 2026, we spent three rounds trying to break our own packages: the browser runtime, the server rendering, the compiler, the CLI, the editor and the way the packages are published. This page says what we tried, what held, what did not, and what we have not tried.

**What it covers.** Version 1.6.0. The attacks ran on its code before the release, and all the weaknesses below were fixed in it.

**What it is not.** The project tested itself: this is no audit by a third party, and no list of attacks proves that a weakness does not exist.

## Reporting a vulnerability

Report it privately with [GitHub's form](https://github.com/Kaitenjo/xaendar/security/advisories/new), never in a public issue: only the maintainers read it, and the fix is prepared there before anything is published. Say which package and version it is in, how to reproduce it, and what an attacker gets from it. The fix goes into the next release. Only the last release receives fixes: none is published for an older version.

## What we hold ourselves to

1. **Safe without configuration.** Text is escaped, dangerous URLs are removed, HTML is sanitized. Turning a protection off takes an explicit choice, such as `trustHtml()`.
2. **The same answer on the server and in the browser.** What one refuses, the other refuses.
3. **Refuse rather than guess.** What cannot be proven safe is a build error or is left out.
4. **Hostile input costs its size, not more.** Data from a user must not stop a server or freeze a page.
5. **Every weakness fixed in the packages leaves a test behind.**

## Attacks that were run, and held

"Held" means that no script ran, no file or secret leaked and no process stopped, unless the row says otherwise. A few of these areas also had a weakness of another kind: those are in [What did not hold](#what-did-not-hold-and-was-fixed).

### In the browser

Run in Chromium, on applications built for production, and once in Firefox and in WebKitGTK.

| Attack | How | Result |
| --- | --- | --- |
| XSS through data | 30 payloads on 4 routes, before and after the hydration: text, attributes, classes, parts, `<textarea>`, `<title>`, SVG, links, component inputs, page state, streamed parts | No script ran |
| XSS through the head of the page | 180 loads with a hostile title, metas, links and JSON-LD | No script ran |
| Dangerous URLs | `javascript:` with changed case, tabs and control characters, `data:text/html`, in links, forms and frames. An SVG image with scripts in a `data:` URL and a page of another site, in 10 places, written by a template or by a user | Removed. The SVG image is shown where the browser runs nothing of it, and another site stays in links and images, never where its page would load inside yours |
| HTML from a user (`@@innerHtml`) | 598,200 random documents in 10 contexts, each parsed twice to look for mutations | No script ran. One way around `trustedOrigins`, with options that keep frames, now fixed |
| User HTML outside its element | 17 documents closing the cell, the item or the paragraph that holds them, in 16 elements of a page of the server, and 1,500 random ones in 14 | None left its element |
| Covering the page with user HTML | An open dialog, a popover and a fixed style over a button | The button is still reached |
| Framework markup forged in user HTML | 19 payloads: hydration marks, streaming templates, declarative shadow roots, slots | All removed, with the same result on the server |
| CSS injection | 13,064 rules made of hostile fragments, and 14 payloads through styles and classes | None left its own declaration |
| Bypassing a strict CSP with Trusted Types | Streaming, `@await`, `@defer`, portals, animations, virtual rows and structured data under `'nonce' 'strict-dynamic'`, with the policies `xaendar#template`, `xaendar#inner-html` and `xaendar#json-ld`. With `xaendar#template` alone, a URL of the visitor bound to an `<object>`, and a value bound to an `on*` attribute and to a `srcdoc`, of a component and of elements with a directive, which the build was told to accept | No violation, no `unsafe-inline`, no `eval`. The values are refused, while the ones the template writes itself work. The URL is refused by Chromium, the engine that checks its type there: `object-src 'none'` refuses it in Firefox and Safari too |
| Reaching a guarded page | 16 spellings of its URL (encoded, case, dot segments, double slashes), 3 races between slow guards, parameters of the same name in nested routes, a guard inside it that fails, a guard only the browser can answer, back after a logout with the real back/forward cache, with a dialog of the page left open and a server slow to answer too | The page never showed. Where only the browser can answer, the page the server sent is seen until the scripts run, then left: have the guard answer on the server too |
| Leaving the site through the router | `javascript:`, `data:`, `blob:`, `user@host` and other origins given to `navigate()`, and the URL of a page opened at `//` read from the router | Refused, and read with one slash |
| Hostile lists | `@for` over `__proto__`, duplicate, null and comment-breaking keys | Rendered and hydrated correctly |
| Lists as long as the data of a user | 20,000 rows, each telling whether it is the one selected, and a total running through 1,500 of them, while the selection changes | Time grows with the rows, not with their square |
| A page in thousands of parts | A streamed page with 2,000 parts, opened before its scripts | All shown, within seconds |
| Freezing the page | 47 hostile patterns in the sanitizer, up to 80,000 repetitions, images of 20 MB in a `data:` URL, the Tab key in 300 nested elements that scroll | Time grows with the size only |
| A field that takes the name of a method | A form with 387 fields, one for each of its members, sent by the server or reached by navigating, before and after the hydration, with 5 directives around and inside it | The form works, and never leaves the page |
| Names that take the place of a global | 6 pieces of HTML, frames included, whose `id` and `name` take the place of a global or of a member of the document, before the application | It starts and works |
| Poisoning an application usable offline | A login in place of the page during a release, a page holding the name of its user, a stored file overwritten by a script, a policy tightened | Neither the login nor the page of the user is stored, and the next release repairs the file and brings the policy |
| The components of a library in Angular, Vue and React | 40 hostile texts given as text, URL, HTML, colour, name of a field, attribute and child, through the wrappers for Angular and Vue and the tags in React, rendered on the server too, for Angular prerendered. Run by hand, in Chromium, Firefox and WebKit | No script ran. An object of the visitor given whole to `v-bind` is not among them: Vue writes its `innerHTML`, as on any element |

### On the server

Run against the `server.ts` that `xd new --ssr` generates.

| Attack | How | Result |
| --- | --- | --- |
| Open redirects and header injection | 35 variants: `//`, `/\`, encoded slashes, line breaks, `javascript:` | None left the site, no header was injected |
| Bypassing a guard | 20 shapes of a protected URL, a nested route whose parameter has the name of the guarded one, a nested guard that fails | None reached the page, or had its data loaded |
| Reading files | Encoded `../`, `%5c`, null bytes and `__proto__` on the static files | Nothing exposed |
| Mixing two users | 600 interleaved requests with different cookies, 200 in four languages | Each received its own data only, in its own language |
| Failing pages and the cookies of others | 48 visitors at once, 36 with a session the API renews, 36 whose page fails or runs out of time | Each received its own cookies only, in an answer no cache keeps |
| Personal pages kept by a cache | 16 pages of routes a shared cache may keep, asked with a session: guards, preloads, layouts, streamed parts, cookies written, the headers of a CDN and of nginx | Those showing something of the visitor are sent with `no-store`, the others hold nothing of them |
| Headers an interceptor passes on | The `Cookie` and the `Authorization` of the visitor copied into the requests of 6 pages of routes a shared cache may keep, by the page and by its guard | The page sends the API neither of them, and holds nothing of the visitor. With a guard, it is sent with `no-store` |
| Data written for the browser | Answers that depend on the cookies, on a token of the server or on another visitor, in pages opened from another site or prerendered | None is written among the data of the page |
| Stealing cookies through an API | An API redirecting to another site | `Cookie` and `Authorization` do not follow |
| Requests a page makes the server send | Addresses that look like the ones of the site, `..` in the path of an API, an API whose requests come back to the server, failures | None reached another address, and the page does not tell where the API is |
| Forged `Host` header | On a site with `ssr.origin` set | It changes neither the canonical URL nor the server's own requests |
| Request smuggling and malformed requests | 19 raw requests: conflicting lengths, `CONNECT`, bad URLs | The server stayed up |
| Exhausting the server | 12,000 different URLs, 2,500 pages kept waiting, 1,120 streams cut half-way | Memory stayed flat, waiting pages ended at their 10 s limit |
| Flooding a connection | Up to 1,000 requests on one connection with nobody reading the answers, 20 slow readers of a file of 100 MB, 400 connections cut | One answer at a time, as fast as it is read, with less than 90 MB held; a connection with more than 100 waiting is closed, and no file stayed open |
| Pages that leave something behind | 6,000 pages with a timer, an effect or a wait that outlives them | Memory stayed flat |
| Slow patterns | Sanitizer, URLs, languages and styles on up to 320,000 repeated tokens, links keeping 3,200 parameters | Time grows with the size only |
| Errors on purpose | Exceptions in effects and timers, components nested without end, 1,500 waiting one in another, data 20,000 levels deep | At most a 500 for that page |
| Forging the console of the server | Line breaks, terminal escapes and formats in the URL of a request, formats in the path of a page that fails | No line was forged, and each error kept its text |
| HTML written by the server | 23 documents of a user in 12 kinds of element, parsed by Chromium, and 5 texts in 9 attributes: classes, parts, links, frames and images | Nothing left its element or its attribute, and no `data:` page can be opened |

### In the compiler, the CLI and the publishing

| Attack | How | Result |
| --- | --- | --- |
| Code injection through a template | 60,000 random templates, for the browser and the server | None broke out of the generated code |
| Code injection through a translation | 20,000 random translations with backticks, `${`, backslashes and separators | Each gave back its exact text |
| Exhausting the compiler | 34 hostile shapes at 20,000 repetitions, built, and open in the editor before they are finished | Time grows with the size only |
| Hiding a dangerous URL from the checks of a template | 14 templates: the parts of an SVG animation or of a `<meta>` refresh in two conditions, or written by a directive; the `sandbox` of an `<iframe>` in a condition; HTML elements that close an `<svg>` | The build refuses each |
| Code injection through a library | 1,500 random names in the manifest of a compiled library | Refused, or none broke out of the generated code |
| Code of a dependency run by the build | A package installed for the browser alone, one taking a name of Xaendar, and what it depends on, each declaring a compiler extension | None ran, and the build names the ones the project installs |
| XML attacks in XLIFF | External entities, entity expansion, 200,000 references | Entities refused, 0.3 s at most |
| A dangerous URL in a catalog | `javascript:` and `data:text/html` given to translated links, frames and images, another origin given to a frame, and a key that is no message | The build fails. A translated link or image may lead to another site |
| Terminal escapes | Control characters in the languages, the keys and the texts of a catalog, and in the manifest of a library, quoted by `xd build` and `xd start` | Refused, or written as escapes |
| A hostile project in the design tokens | 24 hostile files, most of them repeating what their reader looks for, and links to a device, a pipe, a file without end and one of 3 GB | Time and memory grow with the size only, and none of those the links lead to is read |
| Escaping the folder | 15 hostile names to `xd generate`, 15 hostile routes to `xd prerender` | Nothing written outside |
| Injecting shell commands | Separators, substitutions and extra options in `xd update <version>` | Refused before the shell |
| A build that deletes the sources | 4 output folders of an application and 6 of a library that hold sources or other files | Refused, nothing deleted |
| Attacking the dev server from another site | DNS rebinding, cross-origin reads, hijacking the reload WebSocket, on `xd start` and Storybook | Refused |
| Reaching a program of the machine through the dev server | 5 forged `Host` headers on a page asking its own site, and requests to the local port the pages are rendered through over HTTPS | No other program was asked, and that port answered 403 |
| Reading private files of a build | 14 paths aimed at the server bundle, `package.json` and `.env`, the files sent to the browser, and what the first commit of a new project would publish | Nothing exposed |
| A folder opened in the editor | Templates of a folder that was not opened, and a configuration, a compiler extension and a TypeScript another user left above the project; by hand, a folder nobody trusted in VS Code (VSCodium 1.143, used in a browser), whose own settings try to turn that protection off | None of their code ran |
| A hostile repository in the editor | Links to the folders above and to the whole disk, a device that never ends in place of `package.json`, `xaendar.json`, a catalog and a stylesheet of the design tokens, tens of thousands of patterns of custom elements, a tag name of 240,000 characters, `</`, `>` and an expression typed after at least 40,000 tags or type arguments left open; translations, names, values and comments written as markdown | The editor answers, and shows them as text. Only JSDoc comments are read as markdown, as in the hovers of TypeScript. A `tsconfig.json` whose `include` takes the whole disk, by its path or through a link, still has the editor read all of it, as TypeScript does |
| Opening the devtools on a hostile page | Forms with fields named as the members the page is read with, two of them making the way through it a circle, and names of 5,000,000 characters | The panel shows the page, which goes on answering, and receives the names cut |
| What only Windows has | By hand, with Node for Windows under Wine: 74 paths given to the server, 51 to `xd start` and 13 to `xd preview`, many of them written as Windows allows, 25 output folders, a project on a network share, an `npm.cmd` in the project | Two weaknesses, fixed (below). No `.env` was read, and no sources were deleted |
| Secrets in the packages | The contents of the 25 npm packages, the whole Git history, a production bundle | None found, and no package runs a script when it is installed |
| Tampered dependencies | Every lockfile | All from npmjs, with integrity hashes |

### Checked by reading the code only

These look sound, but no attack was run: the scope of the service worker, unknown component inputs, and forged trusted values.

## What did not hold, and was fixed

We found 47 weaknesses, in the last version published or in the code the rounds started from. None is in 1.6.0: all were fixed before it. Five were serious: three in the server, one in the development server and one in the editor.

| Severity | Weakness | Now |
| --- | --- | --- |
| High | A request nobody awaited could stop the rendering server | The error is reported and the server goes on, also when the page ends while it reads the body of an answer |
| High | An error thrown in a timer or in the listener of an event could stop the server of `xd new --ssr` | The error is reported and the server goes on |
| High, development only | The dev server could read files outside the project | Only the templates and styles of its components |
| High | One visitor could fill the memory of the server of `xd new --ssr` | One answer at a time on each connection, read from the disk as it is sent |
| High | Opening a template could run code named by a folder that was not opened | Only the folders opened, and the ones above them whose files are yours, may run extensions |
| Medium | A translation could give a link a dangerous URL | The build fails |
| Medium | A key of a catalog that is no message could replace the translation of a link the build had checked | The build refuses the key |
| Medium | Any dependency declaring a compiler extension had its code run by the build | Only the ones of the `@xaendar/*` packages the project depends on and the ones it lists run |
| Medium | A value in an `<xmp>` or an `<iframe>` could run a script in a page rendered on the server, inside a `<title>` below an HTML element written straight in an `<svg>` | The build refuses the HTML elements written there |
| Medium | Rendered pages had no `Cache-Control`, so a shared cache could keep them | `private, no-cache` by default |
| Medium | A page its route lets a shared cache keep could hold the data or the cookies of one visitor | Sent with `no-store` |
| Medium | Links could leave the site when the page's own path started with `//` | They stay on the site |
| Medium | A guard was not asked again when only a route parameter changed | It is asked again |
| Medium | A guard could read the parameter of a route nested in its own, when both have the same name, and show a visitor the page of another | It receives the parameters of its own route |
| Medium | Visitors who never read their answer could fill the server's memory | They are closed within two minutes |
| Medium | A wrong `ssr.outDir` could make the build delete sources | Refused |
| Medium | A wrong `outDir` of a library could make its build delete sources, or files outside the project | Refused |
| Medium | The `sandbox` of an `<iframe>` written in a condition did not restrict the page already loading | The build refuses it |
| Medium | A value could become the URL of an SVG animation or of a `<meta>` refresh whose parts were written in two conditions, or by a directive | The build refuses it |
| Low | Clicks before the hydration could submit twice | Replayed one at a time, none on a disabled control |
| Low | Going back after a logout could show a guarded page again, opened first or reached by navigating in the application, or a dialog left open on it | Sent with `no-store`. One the browser kept is covered, its dialogs too, and loaded again |
| Low | A form with a field named like a DOM method could leave the page before the hydration | It is held as any other |
| Low | A form with a field named like a DOM member could stop working | Its members are read from their prototype |
| Low | A link in user HTML could give the page it opens control over the tab | `noopener` is enforced |
| Low | HTML from a user could leave its element in a page rendered on the server | The tags that would leave it are removed |
| Low | A component waiting for an element the server never defines, or creating an effect late, stayed in the server's memory | Forgotten once the page is sent |
| Low | User HTML could cover the buttons of the page | What opens over the page is not kept by default |
| Low | An attribute that loads a document was not checked for its origin | Checked as the others |
| Low | Some data of a user, very long, could freeze the page | Time grows with the size only |
| Low | Names in user HTML around the application could stop it from starting | It starts anyway |
| Low | The sanitizer missed one spelling of the backslash | Recognized |
| Low | The server kept rendering for visitors who had left | It stops at once |
| Low | A URL such as `https:host/path`, a path of the site for the browser, had the server ask that host | Read as the browser does |
| Low | The message of a failed request, shown in a page, held the address the server reaches the API by | It names the path alone |
| Low | An application usable offline could store in place of its page what the server answered during a release: a login, or a page with the name of its user | Only the files of the build are stored |
| Low | A stored file a script had overwritten went from a release of an application usable offline to the next | It is downloaded again |
| Low | The pages of an application usable offline kept the headers of an earlier release, a weaker policy included | Each release brings its own |
| Low, development only | A page asking its own site had the development server ask the host its visitor names | It asks itself |
| Low | Control characters in a catalog, or in the manifest of a library, reached the terminal | Refused or escaped |
| Low | A hostile stylesheet could exhaust or stall the editor | Bounded, in linear time |
| Low | A repository only opened in the editor could stall it, with its links or its patterns of custom elements, or fill the memory of the computer, with a device in place of one of its files | Bounded, in linear time, only true files are read, and no link to a folder is followed in the search of the components |
| Low | A hostile template could keep the compiler or the editor busy for minutes, or stop the editor for seconds each time a tag was typed | In linear time |
| Low | An image of another site, named by a hostile project, could load in the hovers of the editor | The names and the values of a project, and the comments of its messages and tokens, are shown as text |
| Low, development only | A page could freeze the devtools looking at it, or send them names of millions of characters | Its forms are read as any other, and the names are cut |
| Low | On Windows, a path written another way reached what the server and `xd preview` keep back: the bundle of the server, and a prerendered page without the headers of its route | Answered with a 404 |
| Low | On Windows, code on the local disk could run in place of a compiler extension of a project on a network share, and an `npm.cmd` in the project in place of npm | The extension is read from the share, and `xd update` tells Windows not to look for npm in the project (Wine ignores that setting: not seen on Windows itself) |
| Low | The editor skills could have run a stranger's npm package | They never download one |

The weaknesses fixed after 1.5.2 but before the rounds are not in the table: the changelog of 1.6.0 tells them. Some of them could run a script in a page rendered by 1.5.2, above all where a template writes a value in an `<xmp>`, an `<iframe>`, a `<noembed>` or a `<noframes>`: update.

## What we did not test

- **Safari on a Mac or an iPhone, and macOS.** The attacks of the browser also ran once in Firefox 162 and in WebKitGTK 2.52 and 2.54, made of the engine of Safari, and held there too: what only Chromium refuses is said in its row. Every pull request runs them in Chromium alone.
- **Windows itself.** The generated server, the development server, the builds and the CLI were attacked with Node for Windows under Wine, which has neither the alternate streams nor the short names of NTFS. npm and the server of the editor did not run there.
- **VS Code on the desktop, and Claude Code itself.** The extension was attacked in a real session of VSCodium opened in a browser, the server of the plugin with a client of ours, and the extension of the devtools in Chromium, not in Firefox.
- **The wrappers of a library in Nuxt, in Next.js and in Angular rendering each request on the server.** Angular was tried prerendered.
- **Sessions lasting hours.**

## What stays with the application

No framework can decide these for you:

- **Authorization belongs to the server.** A guard in the browser decides what is shown, not who may read the data.
- **Cross-site request forgery.** There is no built-in token. JSON bodies make browsers ask first, but an API using cookies needs `SameSite` and a token of its own.
- **Values in API paths.** The parameters of a route and of the query are decoded, and written by whoever made the link: pass them, as any text from a user, through `pathSegment()` of `@xaendar/http`. `encodeURIComponent()` alone leaves `..` as it is, and the URL then leads to another address of the API.
- **What you declare trusted.** `trustHtml()` and its siblings turn the checks off for that value.
- **The locale on the server.** Without the locale of the page, `setLocale()` changes the one of every request being rendered: give each page its own.
- **Error messages.** The message of a failed `resource` with a key is sent to the page: keep internal details out of it.
- **Custom headers.** `fetch` drops `Authorization` when an API redirects to another site, but not headers such as `X-Api-Key`.
- **A script that got into an application usable offline.** A release repairs the files it wrote in the cache, unless it still runs in an open page and writes them again: a release with `remove: true` in the options of `pwa` ends it.
- **Classes in user HTML.** The sanitizer keeps `class`: with utility CSS, user HTML could cover the page.
- **Compiler extensions run code** during the build, as Vite plugins do, and in the editor for a folder you open, or for one above it whose files are yours. Only two kinds run: the ones of the `@xaendar/*` packages the project depends on, and the ones `compilerExtensions` of `xaendar.json` lists. Any other dependency declaring one is named in a warning, and left out: list it with the care you take to install a plugin.

## What keeps it true

Two suites run on every pull request.

**The attacks themselves**, in [`attacks/`](attacks/README.md): 64 of them, run against the packages as they are published, on an application created with `xd new --ssr` and built for production. Anybody can run them again:

```bash
npm ci --ignore-scripts
npm run build:schematics && npm run build:projects
(cd attacks && npm ci --ignore-scripts && npx playwright install chromium)
npm run test:attacks
```

- Each attack checks that its way in is open, so that it cannot pass by attacking nothing; the ones that only read files, that there are files to read. To check the suite itself we took more than 120 protections out of copies of the packages and of the generated server: each time an attack got through, or a second protection still stopped it. Not every attack was checked this way.
- It uses fewer random inputs than the rounds in the tables, to end in a few minutes. `--rounds` and `--seed` give it more, and others.
- A few attacks of the tables were run by hand only: Storybook's development server, the search for secrets in the Git history, the components of a library in Angular, Vue and React, what only Windows has and a folder nobody trusted in VS Code.

It paid for itself at once: while we wrote it, it found a case the first two rounds had missed. A visitor leaving within a few milliseconds, while the server still looked for the page among its files, had the page rendered for nobody. It is fixed, and the attack now leaves that way too.

**The tests of the packages**: more than 16,000, with every line and branch covered, including the ones written for the weaknesses above. Some places to start from:

- URLs and HTML: [`url-sanitizer`](packages/directives/src/utils/url-sanitizer/url-sanitizer.utils.spec.ts), [`html-sanitizer`](packages/directives/src/utils/html-sanitizer/html-sanitizer.utils.spec.ts), [`security`](packages/internals/src/utils/security/security.util.spec.ts)
- Escaping on the server: [`escape`](packages/ssr/src/utils/escape/escape.util.spec.ts)
- Guards and responses: [`router.guards`](packages/router/src/models/router/router.guards.spec.ts), [`router.server`](packages/router/src/models/router/router.server.spec.ts)
- The generated server: [`server-ts`](packages/cli/src/commands/new/templates/server-ts/server-ts.spec.ts), [`request-handler`](packages/common/src/node/request-handler/request-handler.util.spec.ts)
- The dev server and the editor: [`load`](packages/build-tools/src/lib/plugin/load/load.spec.ts), [`project-extensions`](packages/language-server/src/lib/project-extensions/project-extensions.spec.ts)

```bash
npm run test:coverage
```
