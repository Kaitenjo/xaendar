---
paths:
  - "packages/router-directives/**"
---

# @xaendar/router-directives

The directives of `@xaendar/router`: `@@routerLink`. A library of its own, peer of `core`, `di` and `router`: the router never depends on core, and `@xaendar/directives` never brings the router into an application. Nothing depends on it. Build and specs: as `@xaendar/directives` (see `directives.md`); its specs start a real router on `installFakeNavigation` of `@xaendar/router/testing`, which never turns a click into a navigation.

- Only the public API of the router: `href()` for the `href` (base and query, `query`/`queryHandling`), `isActive()` for the active classes (`exact` input) and `aria-current` (always exact: the current page, never a path below it), `navigate()`. No matching of its own; a target of the current page (`?…`, `#…`) names no page and is never active.
- `RouterLinkDirective` is a shell (`*.directive.ts` is out of the coverage): `onInit` creates a `RouterLink` (`models/router-link`) with `inject(this.element, Router)`, which works on the server too (`_ssrStartTag` sets `parentNode` before the directives start), before `_bindHost` reads its private `@HostAttribute` getters (`href`, `class`, `aria-current`, `role`, `tabindex`); the template rendering the element wins over them. The inputs are read by the model through the directive's input signals (`RouterLinkInputs`), never copied.
- A link of HTML (`isLinkElement`: `<a>`/`<area>` by `localName`, not SVG) is followed by the browser, which the router intercepts: its click is taken (`preventDefault`, `router.navigate`) only when it holds an option a link cannot carry (`data`, `replace`, `force`, `viewTransition`, `scroll: 'preserve'`) and `isPlainClick` (main button, no modifier, not prevented, no `target` but `_self`, no `download`). Any other element gets `role="link"` and `tabindex="0"` while it has a target, navigates on a click of the main button or `Enter`, and opens `window.open(href, '_blank', 'noopener')` with `Ctrl`/`Meta`/`Shift` and on an `auxclick` of the middle button, as a link; `Alt` does nothing, an event replayed after the hydration (`_REPLAYED_KEY` of core) counts as not prevented, and an event from a control it holds (`fromInnerControl`: the composed path up to the element, shadow roots included) stays that control's.
- `navigate` throwing (a router not started: a browser without the Navigation API) loads the page (`location.assign(href)`); its rejection (a guard, a loading) goes to `reportError`, as the browser reports the one of a link.
