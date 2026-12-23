---
paths:
  - "packages/common/**"
---

# @xaendar/common

General utilities with no `@xaendar/*` dependency, for the packages and the applications; every export is documented on the site. `toSameOriginPath` and the page of a server (`RenderedPage`, with the `headers` of its response, `toRenderedPage`, `toPageRequest`: the Fetch `Request` of a page from the headers of Node, the origin from the `Host` header (else `:authority`, HTTP/2) parsed as a host alone, `localhost` else, on `https` when `secure` (by default `:scheme` is `https`; the dev server passes `socket.encrypted`, so that the dev server over TLS resolves the URLs of `@xaendar/http` against its real origin), the pseudo-headers left out of the headers; `isRedirectPage`, `fillPageTemplate`: the title of the page in place of the `<title>` of the head, or before `</head>`, its `lang` on the `<html>`, each of its `links` (`PageLink`) and `meta` (`PageMeta`) in place of the first element of the head (`readHead`: read with `scripting`, the elements before its `</head>`, looked for between the elements only, never in a comment or a raw text; else before `<body>`) with its key not taken yet (`rel` and `hreflang` without case; `name` without case, else `property`), the others with that key removed, the rest before `</head>`, then the HTML in place of the outlet, with function replacers; `writeRedirectPage`: refresh, canonical, link, no script) are imported by the `server.ts` that `xd new --ssr` writes, by the dev server and by `xd prerender`.

`negotiateLocale` (`utils/locale`) picks one of the built locales from an `Accept-Language` header (q-values, same quality in header order, the tag written the same else the first of its language, `*` and anything unreadable the fallback, 64 tags at most): the generated i18n `server.ts` and `xd preview` redirect `/` with it.

`scanElements` (`utils/html`) reads the start tags of a page as the HTML parser does (comments and end tags passed over, the doctype as `!doctype`, quoted values holding any character, whole tag names, raw text up to its end tag, the one of a `<noscript>` too with `scripting`, a tag the page ends in dropped), with the value and the indexes of each attribute (the first of a name) and of each tag: `fillPageTemplate` and the CLI's Content Security Policy read pages with it, never with a regular expression on attributes.

`SmallSet` holds the sources and sinks of the `signals` nodes: the item alone, an array of 2–32 items (of their exact number up to 8, replaced by `concat` at each item added: a `push` into an exact array reserves sixteen more slots), a `Set` beyond. Its functions return the value to store. Items are objects that are neither arrays nor `Set`s. A visit (`forEachInSmallSet`, `findInSmallSet`, signals' `forEachSettled`) never changes the set it visits, which the docs say: what it then visits would depend on the size; no copy per visit (the signals' hot path), a caller changing the set visits `smallSetToArray`.

Logic belonging to Xaendar itself (rules of the templates, the runtime or the build that several packages must apply alike) goes in `@xaendar/internals`, never here.
