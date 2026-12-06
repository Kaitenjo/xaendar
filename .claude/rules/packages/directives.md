---
paths:
  - "packages/directives/**"
---

# @xaendar/directives

The built-in directives (`@@animation`, `@@innerHtml` with `sanitizeHtml`/`trustHtml`, `@@class`, `@@style`, `@@componentOutlet`, `@@portal`, `@@rovingFocus`, `@@focusTrap`).

## Build and specs (also `@xaendar/forms`)

- A Xaendar library (`"xaendar": { "library": true }`), built after `core` with `xd build` from a temporary workspace (`dist/.xaendar-library-<folder>`). Its `tsconfig.json` leads `@xaendar/*` to the builds in `dist` (`skipLibCheck`: they declare the global `Signal` several times), so the editor needs `npm run build:projects` once; specs and `typecheck:projects` use `tsconfig.spec.json`/`tsconfig.typecheck.json` on the sources.
- Specs run in the `directives` Vitest project, transpiled by `createBabelPlugin` as `xd test` does. `*.directive.ts` is out of the coverage (Babel's accessor setters are never called): put the behavior in `utils/`/`models/` and test it there.

## Directives

- `@@animation`: `onLeave` is registered only when `leave` holds an animation at start. On the server `enter` only adds the class (the browser animates the server HTML; nothing restarts at hydration). A CSS animation ends (`AnimationEnd`) at an end event of the element itself once the time of the last animation has passed (`Date.now()`, delays included; `readAnimationTimes` counts them by `animation-name`/`transition-property`, the other lists repeated), at a cancel, or after the CSS times plus `END_MARGIN`.
  - Entering goes through `enterClass`: the first `SYNC_ENTERS` (16) elements entering before the next microtask have their computed style read at once, the others together in that microtask, every style before any class is removed, since a style read right after an insertion costs a time growing with the siblings. Leaving stays synchronous (`playClass`): `onLeave` needs its promise at once.
  - The directive is the `MotionSource` of its utils: `ignoreReducedMotion` is read only when the system asks to reduce the motion, since reading an input creates its signal; `prefersReducedMotion` asks `matchMedia` once.
- `@@class`/`@@style` only declare a private `@HostAttribute('class'|'style')` getter converting `value` to a string: core does merging, removal, server writing and cleanup. `toStyleString` throws on a unit outside `CSS_UNITS` and drops a declaration `parseStyleDeclarations` does not read back as itself.
- `@@portal`: `_assertPortable` first (an element at the top of a `@for` row throws in development). The `<xd-portal>` holder has an open shadow root adopting a shared `:host { display: contents }` sheet then the `adoptedStyleSheets` of the element's original root; nodes move with `moveBefore` when both are connected. `onDestroy` removes the holder (the runtime only removes nodes still in their parent).
- `@@rovingFocus`: items are queried whenever needed, never kept, and left out when not `isShown` or inside a nested group (`GROUPS`, by container; a group starting or stopping syncs the groups holding it); a `MutationObserver` re-runs `sync`, since a directive starts before its element renders its children. Keys never with `Alt`/`Control`/`Meta`; `horizontal` swaps in RTL.
- `@@focusTrap`: only the last trap of `ACTIVE_TRAPS` handles events; active, it also listens to the `focusin` of the shadow root holding its container (kept from activation), which the document never hears between two of its elements, each event handled once (`HANDLED_FOCUS`); it focuses in a microtask (content not rendered yet when the directive starts). `collectTabbables` walks the composed tree (open shadow roots, flattened slots, fallback content); an element without `tabindex` is tabbable whatever `tabIndex` says (engines differ for `contenteditable`). `isDisabled` (focus trap and roving items) calls a `disabled` that is a function (the input or model of a component) untracked. `isShown` asks `checkVisibility` for `visibility: hidden` too (`visibilityProperty`, and `checkVisibilityCSS` of older Chrome).
- `@@portal`, `@@rovingFocus`, `@@focusTrap` do nothing on the server: they start in `afterRender`.
- `@@componentOutlet`: a new `options` object recreates the component. Only `component` and `options` are tracked: destroying and creating run `untracked`, so the signals a component reads in `onDestroy` or its constructor never recreate it.
- `sanitizeHtml` needs no DOM, so server and browser write the same HTML: `HtmlTokenizer` tokenizes as the HTML parser does and `HtmlSanitization` writes back only what the policy keeps, well formed, so a different tokenization can only lose content.
  - Linear in the HTML, which may come from a user (the server renders it at each request): at most `MAX_DEPTH` (512) elements open, the innermost closed before a deeper one opens; `_openCounts` skips the searches for an element not open; a tag's attribute names go in a set past 16; a comment's end is found from its first `--`.
  - URLs are checked after decoding references that can hide a scheme. `assertSafeOptions` rejects what always runs code (`script`/`base`/`meta`, `on*`/`srcdoc`, `javascript`/`vbscript`, matching prefixes included); a kept SVG animation never targets `href`.
  - A resource URL is kept only from the application or a project `trustedOrigins`, as the templates check it (`_SECURITY` of core read once; `null` when `resourceUrls` is `'off'`).
  - Application options (`setHtmlSanitizerOptions`, which empties the policy cache) are set in code, not in `xaendar.json`; they join a use's options (lists added, `urlSchemes` replaced).
  - `renderHtml` writes through the Trusted Types policies `xaendar#inner-html` and `xaendar#inner-html-unsafe` of `utils/trusted-html`, never exported since their `createHTML` keeps the HTML as it is. The effect reads the inputs, then writes and dispatches `sanitized` `untracked`: the custom elements of the HTML, a sanitizer and the listeners never rerun it. In `DEV_MODE` (`_DEV_MODE` of core) a microtask throws for an element the template gives content (`assertNoTemplateContent`), since the directive starts before its children render.
