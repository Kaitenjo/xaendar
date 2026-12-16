---
paths:
  - "packages/common/**"
---

# @xaendar/common

General utilities with no `@xaendar/*` dependency, for the packages and the applications; every export is documented on the site. `toSameOriginPath` and the page of a server (`RenderedPage`, `toRenderedPage`, `isRedirectPage`, `fillPageTemplate`: the title of the page in place of the first `<title>` of the template, or before `</head>`, then the HTML in place of the outlet, with function replacers; `writeRedirectPage`: refresh, canonical, link, no script) are imported by the `server.ts` that `xd new --ssr` writes, by the dev server and by `xd prerender`.

`SmallSet` holds the sources and sinks of the `signals` nodes: the item alone, an array of 2–32 items (of their exact number up to 8, replaced by `concat` at each item added: a `push` into an exact array reserves sixteen more slots), a `Set` beyond. Its functions return the value to store. Items are objects that are neither arrays nor `Set`s. A visit (`forEachInSmallSet`, `findInSmallSet`, signals' `forEachSettled`) never changes the set it visits, which the docs say: what it then visits would depend on the size; no copy per visit (the signals' hot path), a caller changing the set visits `smallSetToArray`.

Logic belonging to Xaendar itself (rules of the templates, the runtime or the build that several packages must apply alike) goes in `@xaendar/internals`, never here.
