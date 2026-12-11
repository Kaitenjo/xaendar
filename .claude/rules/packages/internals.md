---
paths:
  - "packages/internals/**"
---

# @xaendar/internals

The logic several packages must apply alike, written once. A peerDependency of every package using it (pinned to the release, like the other peers), so an application has one copy and never declares it. Not a public API: no page on the site, no stability across versions; applications import `@xaendar/common`, never this package. No `@xaendar/*` dependency.

A check or a rule two packages apply (the compiler and the runtime, the client and the server) is written here once, each package keeping only the code reading its own sources; never a copy in each. So:

- unsafe bindings (`describeUnsafeAttribute`, `describeUnsafeElementAttribute`) give the reasons both the compiler reports (`Binding x …`) and core throws for `@HostAttribute`, so template and host attributes agree; the attributes they read (`attributeName`, `http-equiv`) are found in any case on an element listing its attributes (`getAttributeNames`), as the server DOM keeps names as written while the browser's parser normalizes them; likewise the host directive rules (`describeDuplicateHostDirective`, `describeInputExposure`, `describeEventExposure`: rules, order and messages);
- `acceptsShadowRoot` is mirrored by the type `ShadowHostTagName` of core: change both together;
- `DEV_SOURCE`/`isSameSource` let a class replace the registered one only for the same file, which build-tools writes.
- `splitClasses` and `parseStyleDeclarations` run in linear time (a `Set`/`Map` past `LINEAR_LOOKUP_LIMIT` items, a stack for the blocks): their texts may come from users, and core's class opinions go through `splitClasses`.
- A `style` text is read only by `scanStyleDeclarations`, as the tokenizer of CSS reads it (checked against Chromium: `setAttribute('style')` with custom properties): comments dropped (a space; one left open takes the rest), `()`/`[]`/`{}` blocks and functions (only the expected closer closes; a `}` ends nothing), strings ended by a line break (a bad string), URLs without quotes up to their first unescaped `)` (`findCssUrlEnd`, the name before `url(` read with its escapes, `#`/`@` making a hash or an at-keyword), the end of the text closing what is open; a declaration holding a bad string, a bad URL or a closer of no block is left out, as the browser drops it. `readStyleDeclarations` keeps every declaration in order (the server's rules: a fallback stays), `parseStyleDeclarations` one per property, the last `!important` one first, else the last (opinions, the server's `CSSStyleDeclaration`: a fallback is lost, as the docs say). `readStyleValue` reads a value as `setProperty` gets it, rejecting what would not stay one declaration once joined (`;`, anything left open, a trailing backslash); with `rule` also a brace, or a `{`, `[`, `/*` in a URL without quotes, which nesting or a browser reading `×url(` as a function (`NON_ASCII_NAME_CHARACTER`, deliberate) would read as a rule, a block or a comment. Never another scanner of a style elsewhere.
