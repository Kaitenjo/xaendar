# `@xaendar/directives`

The built-in directives, imported with `@import { X } from '@xaendar/directives'`.


The built-in directives, imported by the templates (`@import { AnimationDirective } from '@xaendar/directives'`), and the sanitizer of HTML. `@xaendar/core` and `@xaendar/reactivity`, which every project has, are its peers.

### AnimationDirective (`@@animation`)

```html
<li @@animation(enter="fade-in" leave="fade-out" move="slide")>…</li>
<section @@animation(enter="{slideIn}" leave="{slideOut}")>…</section>
```

`enter` and `leave` are each one CSS class or more, separated by spaces (`enter="animate-in fade-in duration-300"`), or a function (`ElementAnimation`), `move` too (`ElementMove`), `''` by default (no animation); `ignoreReducedMotion="{true}"` animates even with `prefers-reduced-motion: reduce`, which otherwise disables them all.

- `enter`: once the element is rendered, applies the class and removes it when the CSS animations or transitions it runs on the element itself end (`@keyframes` run at once; a transition needs `@starting-style`), or calls the function with the element. On the server the class is written into the HTML (the browser runs the animation on load) and the hydration does not restart it, only removes the class at its end; a function runs at the hydration.
- `leave`: through `onLeave`, registered only when `leave` holds an animation as the directive starts, and gone with the directive (applied by a conditional binding that stops applying it, the element leaves at once): makes the element `inert`, applies the class and waits for the end of its CSS animations or transitions on the element itself, the ones the browser runs (a declared transition whose property the class does not change counts for nothing; at most their CSS times plus a margin), or waits for the promise of the function (`element.animate(…).finished`). Leaves at once without animations. While both branches are in the DOM the layout grows: take the leaving one out of the flow in CSS (`.stage > [inert] { position: absolute; inset: 0 }`). Its `id` and positional selectors (`:first-child`, `+`, `:nth-child`) still see it until it is removed.
- `move`: on the element at the top of a `@for` row, slides it from its old place when the rows are reordered, added or removed, or when one that waited to leave is gone. The class declares only `transition: translate <time>`; the function gets the element, already in its new place, and `{ x, y }` (where it was, from where it is) and returns the `Animation` it starts, cancelled when the row moves again. Place only, not size; nothing for the other changes of the page. Read as the directive starts. For the rows to close up while one leaves, take it out of the flow: `ul { position: relative }`, `ul > [inert] { position: absolute; inset-inline: 0 }`.

### ElementMove (type)

```ts
type ElementMove = string | ((element: HTMLElement, offset: MoveOffset) => Animation | void)
type MoveOffset = { readonly x: number; readonly y: number }
```

The `move` of `@@animation`: CSS classes separated by spaces, or a function animating the row from `offset`: `(row, { x, y }) => row.animate({ translate: [`${x}px ${y}px`, '0px 0px'] }, 250)`.

### ElementAnimation (type)

```ts
type ElementAnimation = string | ((element: HTMLElement) => Promise<unknown> | void)
```

The `enter` and the `leave` of `@@animation`: CSS classes separated by spaces, or a function animating the element.

### SharedElementDirective (`@@sharedElement`)

```html
<img @@sharedElement(name="{`photo-${photo.id}`}") src="{photo.thumbnail}" alt="" />
<!-- in the detail, another component -->
<img @@sharedElement(name="{`photo-${id()}`}") src="{photo().url}" alt="" />
```

Gives the element a name for the view transitions of the document: the browser moves and resizes the element of the old view into the one of the new view with the same name. Browsers ignore a `view-transition-name` declared in a shadow root (stylesheet or `style`): never write it in a component. It animates nothing by itself: change the signal in `document.startViewTransition(() => this.opened.set(id))` (enough for a plain fade of an `@if`/`@switch` too, the blocks render before the browser reads the new view), or navigate with `withViewTransitions()`.

- `name`: any text or number; `null`, `undefined`, `''`: no name. Once among the elements shown together, else the browser skips the transition (console error): a list staying beside the detail gives `null` to the item it opened. Name what moves, not every row of a long list.
- Styled by the document's stylesheet, not the component's: `::view-transition-group(*.xd-shared-element)` for all, `::view-transition-group(photo-3)` for one; add `animation: none` for `prefers-reduced-motion: reduce`.
- Adds the part `xd-shared-element` to the element and to the `exportparts` of the hosts around it: an `exportparts` bound to an expression must list it.

### VirtualRowsDirective (`@@virtualRows`) and `virtualRows`

Lists of thousands of rows: only the ones in view are rendered.

```ts
import { virtualRows } from '@xaendar/directives';

public readonly users = signal<readonly User[]>([]);
public readonly rows = virtualRows(() => this.users(), { size: 40 });
```
```html
@import { VirtualRowsDirective } from '@xaendar/directives'

<ul @@virtualRows(rows="{rows}") aria-label="Users">
  @for (user of rows(); track user.id) {
    <li aria-setsize="{rows.total()}" aria-posinset="{rows.start() + $index + 1}">{ user.name }</li>
  }
</ul>
```

- `virtualRows<Item>(items: () => readonly Item[], options: VirtualRowsOptions<Item>): VirtualRows<Item>`: in the component, never in the template (a `#ref` is the element, not the directive). `rows` is passed uncalled to the directive, called in the `@for`.
- Options: `size` (px, the gap after the row included: exact, or expected with `measure`), `measure: true` (rows of different heights, measured as they are shown), `track` (with `measure`, the key of the `@for` when items are replaced by new objects), `overscan` (5), `initial` (20: the rows of the server), `text: user => user.name` (what `@@typeahead` searches: without it, only the rows rendered).
- `rows.start()`, `rows.total()`, `rows.scrollTo(index, options?: RowScrollOptions)` (`{ block?: 'start' | 'center' | 'end' | 'nearest', behavior? }`): also right after adding an item; with `measure` it always jumps, and the row stays in its place while the rows around it change height, until the user scrolls (a chat stays at its last message).
- On the element holding the rows (`<ul>`, `<tbody>`, `<div>`), one element per row and nothing else inside. It scrolls by itself, or the nearest scrolling element around it does, or the page (a box with `overflow-x: auto` around a wide table is fine: it grows with the rows, and what is around it is followed). One column, vertical. Its `::before` and `::after` are taken.
- `@@rovingFocus` on the same element, or on the `<table role="grid">` around the `<tbody>`, reaches every row, rendered or not: `Home`/`End`, the arrows past the rows in view, `wrap`, the column kept in a grid, disabled rows skipped. When a scroll takes the focused row out of view the list holds the focus, and the next arrow goes on from that row; when the item of the focused row is removed the list holds it too, and the arrows go to the rows that were beside it. Tab enters on the selected row only when it is rendered: open the list with `rows.scrollTo(index)` of it. In happy-dom (no layout) the keys stay among the rows rendered.
- Do not combine with `enter`/`leave`/`move` of `@@animation` on the rows (they run at each scroll). The search of the browser does not find the rows out of view. Below a few hundred rows prefer CSS alone: `content-visibility: auto; contain-intrinsic-size: auto 40px`.

### `openDialog`

```ts
import { openDialog } from '@xaendar/directives';

// ConfirmDialog declares: @Event() public accessor closed!: Output<boolean>;
const confirmed = await openDialog(ConfirmDialog, { owner: this, role: 'alertdialog', label: 'Delete the file', description: `Delete ${this.file()}?`, properties: [{ file: () => this.file() }] });
```

Shows a component in a modal `<dialog>` of the browser (focus given to the element with `autofocus` of the component, or to the first tabbable one, kept inside and given back, Escape, inert page) and resolves with the detail of its `closed` event, typed, or `undefined` when it is dismissed, or its `owner` destroyed or out of the page, kept by a `keepAlive` or removed with the DOM APIs (out of it at the call already, after an `await`, no dialog is shown). It finds the `@xaendar/di` services its `owner` provides or finds (without `owner`, the root's only). To type a wrapper: the options are `DialogOptions<Component>`, the answer `DialogValue<Component>`. Options: the ones of `createComponent` but `target`, plus `label` (`aria-label`), `role` (`'alertdialog'` for a confirmation, with its question in `description`), `description` (`aria-description`; a text, read once as the dialog opens, as `label`), `dialogClass`, `closedBy` (`'any'` for a click outside too, `'none'`). The document's stylesheet styles the `<dialog>` and its `::backdrop`; an exit transition (`allow-discrete`) is waited for. In an event handler, never on the server. A component dispatching `closed` as it starts (`onInit`, `afterRender`: nothing to ask) answers without the dialog being shown; the `closed` of an element inside it, composed too, is no answer. A dialog already in the template needs none of this: `<dialog #confirm>` with `confirm.showModal()`.

- To ask for a value, `<form method="dialog" (submit)="closed.dispatch(field.value)">` in the component shown, with `<input #field required autofocus />` and a `<button>`: fields validated, Enter submits, no navigation. The form alone does not close the dialog, outside the shadow root of the component.
- The page behind still scrolls with the wheel: `html { scrollbar-gutter: stable; }` and `html:has(dialog:modal) { overflow: hidden; }` in the document's stylesheet stop it. They do not see a `<dialog>` in the template of a component (shadow root): for that one set a class with the same `overflow` on `document.documentElement` while it is open.

Menus and tooltips need no directive: `popover` with `popovertarget`, placed with CSS alone, since the button is the anchor: `inset: auto; margin: 0; position-area: block-end span-inline-end; position-try-fallbacks: flip-block`.

### ClassDirective (`@@class`)

```html
<li @@class(value="{ { active: item.id === selected(), done: item.done } }")>…</li>
<div class="card" @@class(value="{theme().classes}")>…</div>
```

Angular's `[ngClass]`: `value` (`ElementClasses`, none by default) is a string of classes, a list or a set of classes, or an object whose keys are classes (several separated by spaces) given while their value is truthy. On a change the classes it no longer holds are removed. Its classes are a source of `class` at the level of the directives: the template's `class` and `class.x` win over it, it wins over the component's `@HostAttribute`, and a class it does not give is left to the others. Written into the page on the server. For a few classes known in advance, `class.x="{…}"` is lighter.

### StyleDirective (`@@style`)

```html
<div @@style(value="{ { 'width.px': width(), backgroundColor: color(), '--accent': accent() } }")>…</div>
```

Angular's `[ngStyle]`: `value` (`ElementStyles`, none by default) is an object of properties, in kebab-case or camelCase, followed by their unit if any (`'width.px'`), or custom properties (`'--accent'`), set to a string or a number, with `!important` when the value ends with it; `null`, `undefined` and `''` set nothing. A key that is not a property, or a unit CSS does not have, throws; a value holding a `;` outside parentheses and quotes is left out. On a change the properties it no longer sets are removed. Merged with the other sources of `style` as `@@class` is with `class`; written into the page on the server. For a few properties known in advance, `style.x="{…}"` is lighter.

### ElementClasses, ElementStyles (types)

```ts
type ElementClasses = string | readonly string[] | ReadonlySet<string> | Readonly<Record<string, unknown>> | null | undefined
type ElementStyles = Readonly<Record<string, string | number | null | undefined>> | null | undefined
```

The `value` of `@@class` and of `@@style`.

### ComponentOutlet (`@@componentOutlet`)

```html
@import { ComponentOutlet } from '@xaendar/directives'

<div @@componentOutlet(component="{card()}") />
<div @@componentOutlet(component="{card()}" options="{cardOptions}") />
<div @@componentOutlet(component="{tab()}" keepAlive="{true}") />
```

Angular's `ngComponentOutlet`: creates the component of the class `component` (required, a class decorated with `@WebComponent`, usually the value of a signal) with `createComponent` and appends it to its element, after its content, or to the `target` of `options` (`CreateComponentOptionsWithOptionalTarget`, the element of the directive then staying empty). When the class or the `options` object changes, the component is destroyed and created again; the directive destroys it when it is destroyed. `null` or `undefined` (a class loaded lazily, not arrived yet) create nothing and destroy the component created. The options are checked against the class: the field giving a generic one is typed with its type arguments, `Constructor<PickerComponent<Row, number>>` (`Constructor` of `@xaendar/types`), else its type parameters are their constraint or `unknown`. Keep `options` in a field of the class and bind what changes through the getters of its `properties`: an object literal in the template, or a `computed` returning a new object, recreates the component at every run. With `keepAlive` (`false` by default) the component left when the class changes is set aside with its state and scroll, one per class, and shown again when its class comes back (`onDisconnect`/`onConnect`): tabs, wizard steps. A new `options` object, `keepAlive` turned off and the end of the directive destroy them (`onDestroy`). The classes it creates are imported by the TypeScript module giving them to the template, which never names them. On the server the component is written in the HTML with its content, and the browser adopts it when it creates one of the same class (another class replaces it, with a warning); its constructor and `onInit` run there: one reading `document` fails the page, so move it into an effect or declare `ssr: { render: false }`. A class loaded with `import()` is the value of a `resource` with `owner: this`, which the server waits for; the HTML stays until the class arrives in the browser. Left to the browser: a `target`, a `scope`, `content`, an outlet on a component or on an element with children in the template.

### PortalDirective (`@@portal`)

```html
<aside @@portal class="drawer">…</aside>
<div @@portal(target="#overlays") class="toast">{ message() }</div>
<p @@portal(target="{ panel }")>…</p>
```

Moves the element, once rendered, to the end of `target` (an element of the same document, a CSS selector matched in the document, `document.body` by default and for `null`, an element not there yet; a change moves it again; a selector matching nothing throws; the target must stay in the document as long as the element, which a removed target takes with it: a selector is matched when given, never again), inside an `<xd-portal>` (`display: contents`) whose shadow root adopts the stylesheets of the component: its rules keep applying, its bindings, listeners, effects and directives follow the template, its components find the `@xaendar/di` services from the place it is written in, and the template removes it, after its leave (`@@animation`, `onLeave`); a conditional binding no longer applying it puts it back in place; the component holding it removed with the DOM APIs (suspended) takes the holder out of the target until it is inserted again. What depends on the place changes: inherited properties and custom properties come from the target (put a theme on `:root`), `:host` is the holder (put states as classes on the element), `::part()`, the slots and the queries of the component (`@Query…` finds nothing in it: put what a query has to find, as a field to focus, in a small component inside the element, which has the query) no longer reach it, bubbling events reach the target, not the component. The server renders it in place; the browser moves it at hydration. Throws in development at the top of a row of a `@for` (apply it inside the row). Prefer `popover` / `<dialog>` with `showModal()` (top layer, nothing moved) for what only has to be above the page.

### RovingFocusDirective (`@@rovingFocus`)

```html
<div role="tablist" @@rovingFocus(orientation="horizontal")>
  @for (tab of tabs; track tab.id) {
    <button role="tab" aria-selected="{ tab.id === selected() }" (focus)="selected.set(tab.id)">{ tab.label }</button>
  }
</div>
<div role="toolbar" @@rovingFocus(items="button" orientation="horizontal" wrap="{ false }")>…</div>
```

The roving tabindex of a composite widget (Angular CDK's `FocusKeyManager`): the group is one stop of the Tab key, its active item `tabindex="0"` and the others `-1`; the arrows of `orientation` (`'vertical'` default, `'horizontal'` swapped in RTL, `'both'`; a static value is checked as its literal: `orientation="horizontal"`), `Home` and `End` move the focus, `wrap` (`true`) goes round. Items in rows (`role="row"`, `<tr>`): up and down follow the column (`colspan` counted, `rowspan` not), and `orientation="both"` makes a grid (a calendar, a table of cells): `Home`/`End` go to the ends of the row, with `Ctrl` to the first and last cell, and `wrap="{ false }"` stays in the row and in the column. `items`: a CSS selector of descendants, by default the ARIA roles `tab`, `menuitem`, `menuitemradio`, `menuitemcheckbox`, `option`, `radio`, `treeitem`, `gridcell` (`items="[role=row]"` for a list of rows taken as a whole); disabled (a form control's `disabled`, or a component's `disabled` input or model), `aria-disabled="true"`, hidden (`hidden`, `display: none`, `visibility: hidden`, also from a slot or a shadow root above them inside the container) and inert items skipped (from one disabled while focused, the keys move from its place), and the items of a nested `@@rovingFocus` (managed by their own group); items a `@for`/`@if` adds or removes followed (`MutationObserver`); the rows of `@@virtualRows` not rendered reached as well; an element no longer an item (another `items`, a nested group started, the directive no longer applied) gets back the `tabindex` it had. Tab enters on the item chosen, also meanwhile (`aria-selected`/`aria-checked`, else `aria-current`), without one on the last focused by the keys, the mouse or code, at first on the first. Left to an item: the keys it handles calling `preventDefault()` (a `role="slider"`) and the ones moving the caret of a text field or of a `contenteditable` element, until the caret is at that end of the text; the arrows of `orientation` always leave a `type="number"`, `"email"` or `"range"` field and a `<select>`. It only moves the focus: selecting on focus is the component's choice (`(focus)`). Items in a child component's shadow root are not found. Browser only: no `tabindex` written on the server. Exported type `RovingFocusOrientation`.

### TypeaheadDirective (`@@typeahead`)

```html
<div role="menu" @@rovingFocus @@typeahead>
  <button role="menuitem">Copy</button>
  <button role="menuitem">Undo</button>
</div>
```

On the element of `@@rovingFocus` (without it, the first character typed throws in development), no inputs: a letter moves the focus to the next item starting with it, round; letters typed within 500 ms are searched together, a space among them included, whatever the case and the accents. The text is the `aria-label` of the item, else its content without what is `aria-hidden` (an icon written as text needs `aria-hidden="true"`): give an `aria-label` to an item showing its label in its own shadow root. A space typed alone stays the item's; text fields and `Ctrl`/`Alt`/`Meta` are left alone. In a list of `@@virtualRows` give `virtualRows` the option `text`. Disabled items are skipped. In a spec: `await rovingFocusHarness(menu).press('u')`.

### FocusTrapDirective (`@@focusTrap`)

```html
@if (open()) {
  <div role="dialog" aria-modal="true" @@focusTrap (keydown.escape)="open.set(false)">…</div>
}
<aside class="drawer" @@focusTrap(active="{ drawerOpen() }" restoreFocus="{ false }")>…</aside>
```

Keeps the focus inside the element while `active` (`true` default; Angular CDK's `cdkTrapFocus`): Tab and Shift+Tab go round its tabbable elements, those components render in their open shadow roots and slots included, as the links and `tabindex` elements of an SVG (tree order, positive `tabindex` order not followed; one radio per group, the checked one), and a focus moving outside is brought back; from a focused element Tab does not reach (a clicked `tabindex="-1"` heading) the browser moves to its neighbours, wrapping only past the ends; the parts of a date and the controls of a player are gone through by the browser; a text that scrolls and holds nothing to focus is a stop, except in Safari, where it needs `tabindex="0"`. Activated, it focuses a microtask later (once the content rendered) the first focusable `[autofocus]` (a `tabindex="-1"` title too), else the first tabbable, else the element (`tabindex="-1"` added if it has none), unless an element inside it holds the focus by then (a panel made modal while the user fills it, a content focusing a field itself): it stays there; deactivated or destroyed, it gives the focus back to the element holding it before when `restoreFocus` (`true`) and it is still connected; the component holding it removed with the DOM APIs (suspended), it is deactivated, and activated again once inserted again. Nested traps: only the innermost active one holds the focus; one deactivated under it leaves it the focus and its restoration, so that closed together, in any order, they give the focus back to the element holding it before the first. Escape is not handled: bind `(keydown.escape)`. Prefer `<dialog>` with `showModal()` for a modal (traps the focus, page inert); use it for drawers, popups, `@@portal` overlays. Browser only.

### rovingFocusHarness, focusTrapHarness (`@xaendar/directives/testing`)

```ts
import { activeElement, createFixture, focus, press } from '@xaendar/core/testing';
import { focusTrapHarness, rovingFocusHarness } from '@xaendar/directives/testing';

const tabs = rovingFocusHarness(fixture.query('[role=tablist]')!);   // after await fixture.whenStable()
await tabs.press('arrowright');
expect(tabs.active()).toBe(tabs.items()[1]);
expect(tabs.tabStops()).toEqual([tabs.items()[1]]);

const trap = await focusTrapHarness(fixture.query('[role=dialog]')!);  // once the trap focused its first element
const [first, , last] = trap.tabbables();
expect(await trap.shiftTab()).toBe(last);
expect(await trap.focusOutside(opener)).toBe(first);
```

The harnesses of the specs, in the secondary entry `@xaendar/directives/testing`, on the helpers of `@xaendar/core/testing` (`press`, `tab`, `focus`, `whenStable`): plain factories whose methods act as the user does then `await whenStable()`, whose reads come from the DOM. `rovingFocusHarness(container): RovingFocusHarness` (throws when `@@rovingFocus` is not applied to the element): `container`, `directive`, `items()` (the descendants matching `items`, disabled, `aria-disabled`, hidden, inert, not shown and nested-group ones left out), `active()` (the item with `tabindex="0"`, `null` for none), `tabStops()` (the matching elements Tab reaches: one while the group works), `focusItem(indexOrItem): Promise<boolean>` (strict `focus`; a `RangeError` for an index with no item), `press(keys): Promise<KeyboardEvent>` (on the focused item, focusing `active()` first when the focus is outside the group, on the container when it holds no item; keys in the syntax of the key filters). Its reads are synchronous: `await fixture.whenStable()` after mounting, the group writing the `tabindex` once its items render. `focusTrapHarness(container): Promise<FocusTrapHarness>` (rejects when `@@focusTrap` is not applied; resolves after `whenStable()`, the trap focusing in a microtask): `container`, `directive`, `isActive()` (the input `active`), `holdsFocus()` (the focus on the container, inside it or in a shadow root inside it), `tabbables()`, `tab()`, `shiftTab()`, `focusOutside(element)`, each resolving to the element holding the focus afterwards (`null` for none). The items of `@@rovingFocus` are in the light tree of its element. In happy-dom `dir="rtl"` does not change the computed `direction`: set `style.direction = 'rtl'` on the container to test the swapped arrows.

### InnerHtmlDirective (`@@innerHtml`)

```html
<article @@innerHtml(html="{post().body}") />
<article @@innerHtml(html="{post().body}" options="{withImages}" (sanitized)="log($event.detail)") />
<span @@innerHtml(html="{icon}") />
```

Renders an HTML as the content of its element (Angular's `[innerHTML]`), replacing what the template puts there, again at each change; on the server it is written into the page. A conditional binding that stops applying it empties the element (with `xaendar#inner-html`); an element the template removes keeps its HTML, during its leave too. `html` (`HtmlContent`: `string | SafeHtml | null | undefined`, `''` by default; `null`/`undefined` empty the element) is sanitized with `sanitizeHtml` and `options` (`HtmlSanitizerOptions`, read once per object: a constant or a field, never an object literal in the template). `sanitizer` (`HtmlSanitizer`, `(html: string) => string`, as `DOMPurify.sanitize`) replaces the sanitizer, `options` aside; an HTML wrapped by `trustHtml` is rendered as it is. `(sanitized)` fires, in the browser, when the built-in sanitizer removed something: `detail` is an `HtmlSanitizeReport` (`{ removedElements: string[], removedAttributes: string[] }`, attributes as `img[onerror]`). With Trusted Types the HTML is written through the policy `xaendar#inner-html` (sanitized here) or `xaendar#inner-html-unsafe` (trusted, or from `sanitizer`): list the ones allowed in the `trusted-types` of the CSP. Emptying the element uses `xaendar#inner-html`. The HTML is not a template: no bindings, listeners or directives; the stylesheet of the component styles it. The tags with which the parser would close the host are removed, their content kept (a block in a host `p`, a `tr` without its table in a `td` or a `div`, an `li` without its list in a `div`, an HTML element in an SVG), and in development a warning names them: use a `div` or an `article` as host, a `ul` for bare `li`s, a `tbody` for bare rows. What is around the host is not known: never a host `span` inside a `p` or an `a` for an HTML with blocks or links.

### sanitizeHtml (function)

```ts
sanitizeHtml(html: string, options?: HtmlSanitizerOptions, element?: string): string
```

The sanitizer of `@@innerHtml` (Angular's `DomSanitizer.sanitize(SecurityContext.HTML, …)`), without DOM: the same result on the server and in the browser. A program of Node, or a page without Xaendar, imports it with `setHtmlSanitizerOptions` from `@xaendar/directives/sanitizer`, the sanitizer alone (`@xaendar/directives` needs the DOM; without `xaendar.json` the default `security` applies). Keeps by default what Angular keeps but `dialog` (open, it covers the application): text-level and block elements, lists, tables, media (`img`, `picture`, `audio`, `video`, `source`, `track`), with their presentational attributes, `class`, `title`, `lang`, the URLs and `aria-*`. Removes forms, SVG, MathML, custom elements, comments, `id`, `name`, `style`, `data-*` and `on*`. A `target` naming a window gets `rel="noopener"` and `rel` loses `opener`, so that the page opened cannot reach the application. A removed element leaves its content, except `script`, `style`, `template`, `noscript`, `iframe`, `noembed`, `noframes`, `object` and `plaintext`, removed with it. URLs (`href`, `src`, every URL of `srcset` and `ping`, `action`, `poster`, `xlink:href`, …) are decoded as the browser does and kept when relative, of an allowed scheme, or `data:` image/audio/video (in base64 and never SVG outside of `src`, `srcset` and `poster`, which show any); otherwise the attribute is removed. The output is well formed: texts and values encoded, every element closed, end tags without start tag dropped, implied ends (`li`, `p`, cells) written. `element` is the `localName` of the element the HTML is written into (`div` by default): the parts of a table without `table` and the `li`, `dd`, `dt` without a list are removed unless it can hold them (`'tbody'`, `'ul'`).

### HtmlSanitizerOptions (type)

```ts
interface HtmlSanitizerOptions { allowElements?: string[]; allowAttributes?: string[]; removeElements?: string[]; removeAttributes?: string[]; urlSchemes?: string[] }
```

`allow…` add to the defaults, `remove…` take off them (a removed element keeps its content) and win over `allow…`; names are case-insensitive, `'data-*'`/`'x-*'` are prefixes. Attributes apply to every kept element, or to one only when written `element[attribute]` (`allowAttributes: ['span[style]', 'img[data-*]']`, `removeAttributes: ['a[target]']`). `urlSchemes` replaces `['http', 'https', 'mailto', 'tel', 'ftp', 'sms']`. Options keeping what always runs code throw: `script`, `base`, `meta` in `allowElements`, `on*` or `srcdoc` in `allowAttributes` (a prefix like `o*` too), `javascript`/`vbscript` in `urlSchemes`; use `trustHtml` or a `sanitizer` for such HTML. A kept SVG `animate`/`set` never animates `href` (its `attributeName` is removed). The resource URLs of allowed elements (`iframe`/`embed`/`frame` `src`, `embed` `code`, `object` `data`/`codebase`, `link` `href`) are kept only for the app's origin or `security.trustedOrigins` of `xaendar.json` (all of them with `resourceUrls: "off"`), as in templates (`//host` read as `https:` whatever the page). The framework's `data-xd-…` attributes (`data-xd-inputs`, `data-xd-client`…) are never kept, whatever `data-*` or a name allows. `setHtmlSanitizerOptions(options)` sets options for every sanitized HTML of the application: a use's lists are added to them, its `urlSchemes` replace theirs; it throws when they keep what always runs code, `undefined` restores the defaults. Allowing `object`, `embed`, `form`, defined custom elements or `style` still lets code or arbitrary CSS through.

### setHtmlSanitizerOptions (function)

```ts
setHtmlSanitizerOptions(options: HtmlSanitizerOptions | undefined): void
```

Sets the options of the sanitizer of `@@innerHtml` and `sanitizeHtml` for the whole application (Angular has no equivalent: its `DomSanitizer` cannot be configured). Call it once, before the first HTML is sanitized, in `main.ts` and, with SSR, in code the server runs too (each has its own module state); HTML already rendered is not sanitized again. Uses without options sanitize with these; a use's options are joined with them. Throws on options keeping what always runs code; `undefined` restores the defaults.

### trustHtml (function)

```ts
trustHtml(html: string): SafeHtml
```

Angular's `bypassSecurityTrustHtml`: bound to the `html` of `@@innerHtml`, the HTML is rendered without sanitizing it. Only for HTML the application builds or has already sanitized.
