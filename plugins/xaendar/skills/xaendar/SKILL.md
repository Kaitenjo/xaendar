---
name: xaendar
description: Writing, editing, testing and debugging Xaendar Web Components — `*.xd.component.ts` classes, `*.xd.component.html` templates, directives, signals from `@xaendar/reactivity`, stylesheets, and the `xd` CLI. Use whenever a project depends on `@xaendar/*`, a file ends in `.xd.component.ts`/`.xd.component.html`/`.directive.ts`, the user mentions Xaendar, `@WebComponent`, `CustomElement`, `@Property`, `@Event`, `@Model`, `@Query`, `@HostAttribute`, `@HostListener`, `createComponent`, `renderToString`, `renderPage` or `xd new`/`start`/`build`/`test`/`prerender`, asks for server-side rendering of Xaendar components, or asks to port Angular code to Xaendar.
---

# Xaendar

Xaendar builds Web Components from a template language extending HTML5. No virtual DOM: the compiler wires each DOM node to the signals it reads. Every component is a real custom element with an open shadow root. The syntax resembles Angular's but is a different, much stricter language: check [references/template-syntax.md](references/template-syntax.md) before carrying Angular habits over; to port Angular code, read [references/angular.md](references/angular.md).

## Project layout

```
my-app/                 xd new my-app --style css   (css | scss | sass | less; runs npm i)
├── package.json        scripts: start (xd start), build (xd build), test (xd test)
├── xaendar.json        { "name", "generate": { "components": { "style": "css" } }, "customElements": ["sl-*"], "compilerExtensions": ["./tools/audit.js"], "tokens": ["src/tokens.css"], "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }
├── tsconfig.json       also type-checks the templates: run xd from this folder
├── vite.config.ts      plain Vite config (root: 'src', port 4200): xd adds Babel (decorators) + xaendarPlugin()
├── .gitignore          node_modules, dist, coverage, .vitest, .env
└── src/
    ├── index.html      links styles.<ext>, loads main.ts
    ├── main.ts         loadSignals() from @xaendar/signals, then await import('./bootstrap')
    ├── bootstrap.ts    imports the root component for its effects
    ├── styles.<ext>    page styles: they do not reach inside components
    └── my-app-root/    my-app-root.xd.component.ts / .html / .<ext> / .spec.ts
```

- `xd` comes from `@xaendar/cli` (`npm i -g @xaendar/cli` for `xd new`, which asks the style when `--style` is missing, once the folder of the project is empty or missing; `-p` names where to create it, missing folders included; installed globally it runs the CLI the project installs, when there is one; `--routing` adds the router: `@xaendar/router` and `@xaendar/di`, `src/app.routes.ts` (the table, registered for the types of the router), `src/pages/home-page`, a `bootstrap.ts` starting it and `xd-router-outlet` in the root template and in `customElements`, see [references/api/router.md](references/api/router.md); `npx xd` in a project).
- Updating Xaendar: `npx @xaendar/cli@latest update [version] [--dry-run]` sets every `@xaendar/*` package to the same version and installs them (they work only together: never update one alone); the code to change is in the changelog of the release and in the errors of `xd build`.
- Devtools: `xd start` adds a panel to the page (the **Xd** button or Alt+Shift+X: component tree, editable signals, effects, recorded updates with their cost, providers, hydration), for the user to look at; `"devtools": false` in `xaendar.json` removes it. Nothing to import, nothing in a build. An automated browser test on `xd start` sees its `<div>` after `<body>`.
- Design tokens: `"tokens": ["src/tokens.css"]` in `xaendar.json` links the stylesheets of the custom properties to every page and checks the names read and written (warnings of `xd start`, `xd build` and the editor): see Theming in [references/patterns.md](references/patterns.md). `@xaendar/design-tokens` gives the same to a Vite project without Xaendar: `designTokens({ tokens: ['src/tokens.css'] })` among its plugins.
- Lint: `@xaendar/eslint-plugin` (`npm i -D eslint @xaendar/eslint-plugin`, `eslint.config.js`: `import xaendar from '@xaendar/eslint-plugin'; export default [xaendar.configs.recommended];`) reports in the TypeScript code a signal's value changed in place, a signal read after an `await`, in a field or without its call, a write in a `computed` or from the effect's own read, `dispatchEvent` or a custom element created in an effect outside `untracked`, unsafe HTML. When a project has it, run `npx eslint .` after the changes; not in `xd new`: never add it unasked.
- `main.ts` loads the app with a dynamic import: a static one evaluates `@xaendar/core` before `loadSignals()` (`ReferenceError: Signal is not defined`).
- A component or directive is defined when its module is evaluated. A template's module imports its `@import`s, so importing the root in `bootstrap.ts` defines everything templates use. A class used only from TypeScript (`createComponent`, `@Query(Class)`) is imported by the module using it.
- `xd generate component <name> -p <folder>` (`xd g c`, `-f` overwrites) creates `<folder>/<name>/` with `<PascalCase>Component`, template, stylesheet (format of `xaendar.json`) and spec.
- Lazy loading: `@import lazy { X } from '…'` type-checks a tag without loading its module (load it with `import()`); `@defer (triggers) { … }` loads the modules only its content renders when a trigger fires (specs drive it with `@xaendar/core/testing`, see the `test` skill). A tag rendered before its class is defined shows nothing until then, keeping the bindings set meanwhile.
- `xd generate page <name>` (`xd g p`; `-r <route>`, `--routes <file>`, `-p`, `-f`) generates the component of a page in `src/pages` (beside the table) and writes its lazy route first in the `defineRoutes([...])` of `src/app.routes.ts` (the path: the name without `-page`); a missing table is created; the route is only printed, for you to place, when the table is written another way (no `defineRoutes([`, or several and none exported as `routes`) or the path holds a `:name` or `**` segment, which first would hide the routes after it. `xd generate guard <name> -p <folder>` (`xd g gd`) writes `<name>.guard.ts` (`<camelCase>Guard: CanActivate`) and its spec on `guardContext`.
- Server-side rendering (`xd new --ssr`, `ssr` in `xaendar.json`, `@hydrate`, `@client`, `xd prerender`) : see [references/ssr.md](references/ssr.md). Workspace libraries (`xd generate library`, `libs`): [references/patterns.md](references/patterns.md), Libraries.
- Translations (`@xaendar/i18n` installed, the `i18n` section of `xaendar.json`: `sourceLocale`, `locales`, `source`, `missing`): `xd extract-i18n [--format json|xliff] [--check] [--clean]` and `xd import-i18n <file.xlf>... [--locale <tag>]` write and merge the catalogs of the messages marked in templates and code, `xd build` then writes one bundle per language into `dist/<locale>` (`--locale <tag>` also on `xd prerender` and `xd start`; `xd new <name> --i18n` scaffolds it), or, with `"mode": "runtime"` (`xd new <name> --i18n runtime`), one build changing language in place (`startI18n`, `setLocale`, `withBases`/`switchBase`). The workflow, the syntax, the configuration, the choice of the mode, the editor features and the limits: [references/i18n.md](references/i18n.md); errors: [references/errors/build.md](references/errors/build.md), CLI.
- Compiler extensions add syntax to the templates of a project (`@xaendar/i18n` gives `i18n`, `@plural` and `@select`, and translates `msg` in code), check and complete the arguments of the directives of a package (`@xaendar/router`: the targets of the links, and the table of routes in a build) and declare its signals: a package declares its module in `"xaendar": { "compilerExtension": "./dist/compiler.js" }` of its `package.json`, and installing it is enough; `compilerExtensions` of `xaendar.json` lists package names or `./` paths of the ones the project writes itself (listed first, then the dependencies by name; a failing one stops `xd start`/`build`/`test`, the editor logs it and goes on without). Writing one, its errors, the testing and the editor hooks: [references/compiler-extensions.md](references/compiler-extensions.md).

## A component

```ts
// counter/counter.xd.component.ts
import { CustomElement, Event, Property, WebComponent, type Aliased, type InputSignal, type Output } from '@xaendar/core';
import { computed, signal } from '@xaendar/reactivity';

@WebComponent({
  selector: 'app-counter',                       // lowercase, with a dash; string literals only
  styleUrl: './counter.xd.component.css',        // optional; .css, .scss, .sass or .less
  templateUrl: './counter.xd.component.html'
})
export class CounterComponent extends CustomElement {
  @Property(0)
  public accessor start!: InputSignal<number>;
  @Property.required({ alias: 'label' })               // bound as label="…" everywhere; the type declares it too
  public accessor caption!: Aliased<InputSignal<string>, 'label'>;
  @Event()
  public accessor changed!: Output<number>;
  public readonly count = signal(0);
  public readonly total = computed(() => this._computeTotal());

  public increment(): void {
    this.count.update(count => count + 1);
    this.changed.dispatch(this.total());
  }

  private _computeTotal(): number {
    return this.start() + this.count();
  }
}
```

```html
<!-- counter/counter.xd.component.html -->
<button title="{caption()}" (click)="increment()">{ caption() }: { total() }</button>
@if (total() > 5) {
  <p>That is a lot</p>
}
```

```html
<!-- a parent template -->
@import { CounterComponent } from './counter/counter.xd.component.ts'

<app-counter start="{2}" label="Clicks" (changed)="log($event)" />
```

## Rules that prevent most failures

**Class**
- Extend `CustomElement` (components) or `CustomDirective<E>` / `StructuralDirective` (directives).
- Inputs: `@Property(default)` / `@Property.required()` on `public accessor x!: InputSignal<T>`. An attribute writes an input only with `@Attribute()`, an input is reflected on its host with `@Reflected()`: both written above the `@Property`/`@Model` (`@Attribute() @Reflected() @Property(false)`), never `reflect`/`attribute` options, which no longer exist. Outputs: `@Event()` on `public accessor x!: Output<T>`, with a type argument when the parent reads it (else `$event` is `CustomEvent<null>`).
- An input the component also writes (a toggle's `checked`, a stepper's `value`) is one model: `@Model(default)` / `@Model.required()` on `public accessor value!: ModelSignal<T>`, never `@Property` + `@Event` `xChange` + a local copy. `set`/`update` dispatch `valueChange` (detail: the value) only when it changes, never when the parent sets it. The parent binds it with `[(x)]="signal"`: a writable signal (a `signal()`, its own model, a variable or property holding one), no braces, no `()`; it means `x="{signal()}" (xChange)="signal.set($event.detail)"`.
- Queries on `accessor x!: QuerySignal<…>`: `@Query`, `@Query.all`, `@Query.content`, `@Query.contentAll` take a CSS selector, a component class or a directive class (giving its instances); `@Query.ref('name')`/`refAll`/`refRequired` find the elements of a ref `#name`; `@Query.required`/`contentRequired` drop `null` and throw when read with no match. View queries fill after the render, content queries after `afterRender`. Content queries look into the light DOM, slotted or not (Angular's `contentChild`/`contentChildren`): `{ descendants }` defaults to `true` for `@Query.content`, `false` for `contentAll`; `slot` is a plain attribute (`'[slot="footer"]'`).
- Host element (the component, or a custom directive's element): `@HostAttribute('aria-checked' | 'class.on')` on a field, getter or accessor; `@HostListener('click' | 'window:resize' | 'document:keydown', options?)` on a method (event typed by its name). Applied at each render (before `afterRender`; after a directive's `onInit`), removed when the framework destroys the element (kept while it is suspended; `window:`/`document:` listeners leave until it resumes): prefer them to effects and listeners set up in `onInit` and undone in `onDestroy`. `null`/`undefined` are no opinion (the template or directives decide, or it is removed), `false` removes, `true` writes it empty: write ARIA states as `String(value)`.
- To extend a native element keeping its semantics, focus, forms and accessibility (a button, link, input, table row), declare a customized built-in element: `@WebComponent({ selector: 'copy-button', extends: 'button' })` on `class CopyButtonComponent extends customElementOf(HTMLButtonElement)` (a tag whose class is `HTMLElement`, as `section`, `nav`, `article`, extends `CustomElement`); templates write `<button is="copy-button" label="…">`, `is` static. Only a tag accepting a shadow root (`div`, `span`, `p`, `section`, `article`, `aside`, `nav`, `header`, `footer`, `main`, `blockquote`, `h1`–`h6`, `body`) takes `templateUrl`/`styleUrl`; on the others the component adds inputs, events, host bindings and host directives to the native element, whose content stays its own. Safari supports none: the page loads a polyfill (`@ungap/custom-elements`) first. `xd test` (happy-dom) calls none of their lifecycle callbacks.
- Two libraries (or two versions of one) declaring the same selector: the application creates a scope in one module (`export const legacy = createScope('legacy', { elements: { 'acme-button': AcmeButtonV1 }, directives: { tooltip: TooltipV1 } })`) and the templates importing it write `<legacy:acme-button>`, `@@legacy:tooltip`; the global name stays to the other version. A component created in a scope renders in it what the scope holds. See `patterns.md`, Conflicting selectors.
- Never name an input after an attribute every element reflects (`id`, `title`, `hidden`, `lang`, `tabIndex`, `aria-*`…): the build warns, since `title="…"` would set the input (the native attribute then needs `attr.title`).
- Never name a member after an `HTMLElement` member (`title`, `lang`, `hidden`, `remove`, `click`, `attributes`, `matches`, `id`, `style`…): TS2416 and cascading decorator errors. Rename it and keep the attribute with `alias`: `@Property('ts', { alias: 'lang' }) accessor language!: Aliased<InputSignal<string>, 'lang'>`. Templates, `createComponent` and `renderToString` bind an aliased input only by its alias.
- A `transform` taking another type declares it as the second type argument (`@Property(0, { transform: (value: string) => Number(value) }) accessor size!: InputSignal<number, string>`), or `@Property` does not compile.
- Template members are `public`. A module constant, function, enum or signal the template reads is imported with `@import`, never aliased by a member. State and logic stay in the class: import types, enums, shared helpers and store signals, not everything just because it is possible.
- A module signal is read by the class directly (`count()`), never copied into a member or forwarded by a method. Bindings follow every signal they read at runtime, however they reach it. Annotate a member holding a signal created elsewhere with its `@xaendar/reactivity` type (`count: Signal<number> = readCount()`; your own alias is not recognized) so `@if` narrows it. A member holding the value (`count = readCount()()`) is read once: its bindings never change.
- Lifecycle: `constructor` (once; nothing rendered) → `onInit()` (every render, before it) → render → `afterRender()` (elements and view queries available) → `onDestroy()` (when the framework destroys it: an `@if` branch left, a `@for` row removed, `destroy()` of a reference). An element removed by its template is destroyed, and rendering it again creates a new instance. An element removed by code with the DOM APIs (`remove()`, `insertBefore()`, a drag-and-drop library) is suspended instead: render, children and state kept, effects no longer watching, `window:`/`document:` host listeners gone, `onDisconnect()` called; inserted again it resumes (`onConnect()`, effects whose signals changed run once, no `onInit`, no render). Never move or remove the nodes a template renders with DOM APIs (the template no longer knows where they are); moving a whole component is fine. Create effects with `this.effect(fn)` in `onInit`, or `afterRender` when they use the template's elements (in a field or the constructor they start at the insertion, once the inputs are bound, before `onInit`, again at each insertion; an element never inserted runs none); they are disposed with the component. Create components with `createComponent(Class, { owner: this, … })` in `onInit`: one created in the constructor is not created again after the framework destroyed the component. Remove manual `window`/`document` listeners, timers and observers of outside elements in `onDestroy` and in `onDisconnect`, adding them again in `onConnect`, with a stable arrow-function field: a suspended component never inserted again is collected without `onDestroy`, unless something outside still holds it.
- With `ssr` in `xaendar.json`, the constructor, field initializers, `onInit` and the render also run on the server, without `document`/`window`: guard with `typeof document !== 'undefined'` or move the code to `afterRender` or an effect (browser only). Module state is shared by every request. The server waits for the `resource()`s of a component before writing it; give the ones the template renders a `key` so that the browser starts from the server's value (`httpResource` keys its `GET`s itself).
- A parent binds a child's inputs and listeners before inserting it: `onInit` and the first render see them, and events emitted from `onInit` reach the parent. Still read inputs reactively: bound values change.
- In a directive, `this.element` is unavailable in the constructor: set up in `onInit` (`this.effect` works there; one created in the constructor starts with the directive, before `onInit`, the element set). A directive starts before its element's children are rendered: wait a microtask to read them.
- Built-in directives of `@xaendar/directives` ([references/api/directives.md](references/api/directives.md)); use them instead of hand-written DOM code:
  - entering/leaving animations: `@@animation(enter="fade-in" leave="fade-out")` (a class, or a function returning a promise), and `move="slide"` (`.slide { transition: translate 250ms }`) for the rows of a `@for` changing place, `@@sharedElement(name="{…}")` with `document.startViewTransition` or `withViewTransitions()` for an element growing from a list into its detail (a `view-transition-name` in a component is ignored by the browsers), never a delayed signal change: a block removes its elements at once, and only `onLeave` (core, called in a directive's `onInit`) keeps one in the DOM while it leaves;
  - computed or many classes/styles: `@@class(value="{…}")`, `@@style(value="{…}")` (Angular's `ngClass`/`ngStyle`: a string, list, set or object of conditions; an object of properties, `'width.px'` keys included), never `classList`/`style` written in an effect: they merge with the template's `class`/`style` (which win) and render on the server. For a few known keys use `class.x`/`style.x`;
  - an HTML string: `@@innerHtml(html="{html}")` on an empty element, never `innerHTML` by hand: sanitized (`options`, `sanitizer`, `trustHtml` for HTML the app controls), written on the server too;
  - a class chosen at runtime: `@@componentOutlet(component="{card()}" options="{cardOptions}")` (Angular's `ngComponentOutlet`), recreated when the class or the `options` object changes: keep `options` in a field and bind what changes through its getters; `keepAlive="{true}"` sets the one left aside with its state (tabs);
  - keyboard focus: `@@rovingFocus` on tabs, menus, listboxes, toolbars (one Tab stop, arrows/`Home`/`End` inside; `orientation="horizontal"`) and `@@focusTrap(active="{ open() }")` on a non-native dialog, drawer or popup (Tab goes round, focus given back on close), never `tabindex` juggling or Tab handling by hand; a modal is a `<dialog>` with `showModal()`, which traps the focus itself.
- Links to the routes of `@xaendar/router`: `<a @@routerLink(to="/users" activeClass="active")>` of `@xaendar/router-directives` ([references/api/router-directives.md](references/api/router-directives.md)) writes the `href` with the base, the active class and `aria-current`; never a click listener on a link nor an `href` bound next to it.
- Create components in code (toasts, dialogs, panels) with `createComponent(Class, { owner: this, … })` imported from `@xaendar/core` (`owner` a component or a custom directive; `this.createComponent` does not exist); `document.createElement` gives no inputs (only for a root element).
  ```ts
  const toast = createComponent(ToastComponent, {
    owner: this,
    target: document.body,
    properties: [{ message: () => this.message() }, { condition: () => this.urgent(), level: () => 'error' }],
    events: [{ closed: () => { toast.destroy(); } }],
    directives: [TooltipDirective],
    content: [document.createTextNode('Saved')]
  });
  ```
  With `owner` and no `target` it goes into the owner's host element; without `owner`, `target` is required and the component lives until `destroy()`. Getters run in effects; a group with a `condition` resets its inputs to their defaults when it stops holding; an input goes in one group only; no structural directives. The component is destroyed with its owner, after `onDestroy`; `toast.destroy()` does it earlier, while removing the element with DOM APIs only suspends it, its bindings alive.

**Template** (full language in [references/template-syntax.md](references/template-syntax.md))
- Read every signal of the class with `()`: `@Property`, `@Model`, `@Query`, `signal`, `computed` members and those of host directives (`{ label() }`, `@if (loading())`, `title="{caption()}"`). An input is a signal, not Angular's plain `@Input()` value: without the call `@if (loading)` is always true, `{ label }` renders the object, `type="{type}"` passes the signal, and the compiler reports it only where the type does not fit. A signal goes without the call only where the signal itself is passed (a listener argument, `[(x)]="sig"`). Template variables (`@let`, `@for` items, `$index`, `<template>` parameters) and members holding plain values take no parentheses.
- `{ expr }`, not `{{ }}`. A literal `@ < { }` is `&commat;`, `&lt;`, `&lbrace;`, `&rbrace;` or `{ '@' }`, `{ '<' }`, `{ '{' }`, `{ '}' }`. Double quotes around every attribute value. Self-close every element without content, native ones too (`<div class="spacer" />`, `<input />`).
- An attribute is fully static or one expression: `class="{`btn ${kind()}`}"`, not `class="btn { kind() }"`. One class: `class.name="{expr}"`; one style property: `style.name="{expr}"` (`style.width.px` takes a number, `style.--accent`); one part exposed to `::part()`: `part.name="{expr}"`; `exportparts="inner: outer"` forwards an inner component's parts. `class`/`style`/`part` merge key by key with directives and component (template > directives > component, a single key > the string); other attributes merge whole with the same precedence; `null`/`undefined` are no opinion. `attr.name="…"` always writes the attribute, never a component input (`attr.class`/`attr.style`/`attr.part` are errors).
- Boolean attributes (`disabled`, `checked`): bind a boolean (`disabled="{busy()}"`, `false` removes it) or use a conditional binding in the tag. `aria-*` and enumerated attributes (`draggable`, `spellcheck`, `contenteditable`) get `"true"`/`"false"`; bind `String(x)` where another attribute must keep the text `"false"`.
- A listener is one method call with expression arguments (`save($event.key, count() + 1)`): no assignments, arrow functions or statements. Key events as in Angular: `(keydown.enter)`, `(keyup.escape)`, `(keydown.control.shift.z)` (modifiers matched exactly), `(keydown.code.keya)`; same in `@HostListener('document:keydown.escape')`. No `.prevent`/`.stop`: call `preventDefault()` in the method.
- Expressions allow `!` but no `new`, arrow functions or assignments. `as Type` closes a whole interpolation (`{ value() as string }`) or casts a call argument (`(input)="search($event.target as HTMLInputElement)"`, `{ format(value() as Date) }`, `@render`): type-check only.
- `@import { X } from './relative/path.xd.component.ts'` at the top for every component and directive used (packages and `tsconfig.json` aliases work; a package's components only when built by `xd build` as a library, with its `xaendar-manifest.json`), and for the functions, constants, enums, signals and types the expressions read. Tags of other libraries go in `customElements` of `xaendar.json`.
- `@for (item of items(); track item.id) { … } @empty { … }`: arrays, numbers, any iterable (`Map`, `Set`, generators), never strings. The item, `$index`, `$first`…`$count` are values (`item.name`, `$index + 1`), like `@let` and `<template>` parameters: calling one is a compile error unless it holds a function. Without `track` the item is the key.
- `<template row(item: Item)>` declares a template rendered by `@render row(item)`. It is also a value, `TemplateRef<[item: Item]>`: pass it as an input (`rowTemplate="{row}"`) or as content (a child of the component's element, read with `@Query.contentTemplate<[item: Item]>('row')`, whose parameters the parent may leave untyped: `<template row(item)>`); the component renders it with `@render rowTemplate()(item)`, its content still reading the parent. Several templates under one name (table columns) are read with `@Query.contentTemplateAll`, each with the static attributes of its `<template>` (`header="Total"`). A `<template>` without `name(…)` is the plain element, static content cloned by code.
- `i18n` and `i18n.<attribute>` (`<h1 i18n="meaning|description@@id">Hello, { name() }!</h1>`, `<button i18n.title title="Close">`) mark a message to translate, and `@plural (count()) { @case (0) { … } @one { … } @other { … } }` and `@select (gender()) { @case ('female') { … } @other { … } }` are one message each, when `@xaendar/i18n` is installed (its compiler extension reads them; without the package `i18n` is an ordinary attribute, and an input a component may name so, and the blocks are unknown keywords): static, in lower case, not in a conditional binding, not on a `<template>`; the content is text, interpolations and unmarked elements, never a block. They are no DOM attributes and change the output only in a build with a catalog. The rules of the markers, the branches and the messages in code: [references/i18n.md](references/i18n.md).
- Security: no `<script>`/`<style>` in a template. With `security.rejectUnsafeBindings` of `xaendar.json` (default `true`; `@HostAttribute` throws the same at run time) it is an error to bind an expression to `on*` or `srcdoc`, to an `<iframe>`'s `sandbox`/`allow`/`allowfullscreen`/`referrerpolicy`/`csp`/`credentialless`, to the `attributeName` of an SVG `<animate>`/`<set>` (or its `to`/`from`/`by`/`values` when it animates `href`), to a `<meta>`'s `http-equiv` or a refresh's `content`: listen with `(event)`, or write the attribute statically. Bound URLs are checked at run time, server and `@HostAttribute` included: `security.urls` (default `"remove"`, leaving the attribute out; `"warn"` writes it with a warning) for `javascript:`/`vbscript:`/non-media `data:` in `href`/`src`/`srcset`/`ping`/`action`…; `security.resourceUrls` (default `"remove"`) for absolute URLs loading a resource (`<iframe src>`, `<embed src>`, `<object data>`, `<link href>`, `<base href>`) from an origin not in `security.trustedOrigins` (`//host` is read as `https:` whatever the page: an `http:` origin of local development passes only for URLs writing `http://`). Mark a URL the app builds with `trustUrl(url)` / `trustResourceUrl(url)` of `@xaendar/core` where it is built; never turn the checks `"off"` for it. `security` is the project's alone, applied to its libraries' components too: a library of `libs` declares none, and its templates are checked with the defaults.

**Styles**
- `styleUrl`: `.css`, `.scss`, `.sass`, `.less` (`sass`/`less` in the devDependencies). Sass/Less `@use`/`@import` resolve at build time; an `@import` in a `.css` is dropped, and a relative `url()` resolves against the page: use absolute paths (`public` folder).
- Page styles and resets do not enter shadow roots, and `:root` matches nothing in a component: use `:host` (custom elements are `display: inline` by default), `:host(.x)`, `::slotted()`, `::part()` and CSS custom properties.

**Signals**: `signal`, `computed`, `effect`, `untracked` from `@xaendar/reactivity` (the types of inputs, models and queries, `InputSignal`, `ModelSignal`, `QuerySignal`, from `@xaendar/core`). Read by calling (`count()`) or `get()`, in templates too; write with `.set(v)`/`.update(fn)`. Values compare with `Object.is`: write new arrays/objects, never mutate. A derived value the user can also change (a selection kept while the list holds it) is `computed(previous => …, { writable: true })`, never a signal written back by an effect. Data loaded from signals (a user for an id input) is `resource(() => params, ({ params, abortSignal }) => fetch…, { owner: this })` in a field initializer, never an effect starting requests by hand, shown with `@await (user) { { user().name } } @loading { … } @error (error) { … }` ([references/template-syntax.md](references/template-syntax.md)); a plain HTTP request is `` httpResource<User>(() => `api/users/${this.id()}`, { owner: this }) `` of `@xaendar/http` ([references/api/http.md](references/api/http.md)), never `fetch` in an effect. Effects rerun in a microtask. Shared state: modules exporting read-only `computed`s and functions; state belonging to a part of the page (one per page, panel or row) is given by an element with `@xaendar/di` ([references/api/di.md](references/api/di.md)): `@Provide` on the giving component, `@Inject` accessors read once connected, the values changing being signals.

## Code conventions

Apply them in every class and template you write or edit, unless the project states otherwise; the `xaendar-reviewer` agent checks them.

Classes:
- **Member order**: public fields (decorated accessors included) → protected → private → getters and setters (public, protected, private) → `constructor` → `onInit` → `afterRender` → public methods → protected → private → `onDisconnect` → `onConnect` → `onDestroy`. Static members go with their kind and visibility. Fields run in declaration order: a public field needing a private one eagerly is declared without initializer and assigned in the constructor.
- **Decorator options**: `selector` first, the rest alphabetical (`selector`, `hostDirectives`, `styleUrl`, `templateUrl`).
- **Private members** start with `_` (`private readonly _labels`, `private _write()`).
- **Computed fields** never inline their callback, one-liners included: a private `_compute<FieldName>()` with an explicit return type, called by the field (`total = computed(() => this._computeTotal())`, as in the example above); module-level store computeds stay inline.
- **Input types** narrower than the default infers (literal unions, empty arrays, nullable, `unknown`) go in the generic of `@Property`, same type on the accessor (`@Property<Aliased<InputSignal<CodeLang>, 'lang'>>('ts', { alias: 'lang' }) public accessor language!: Aliased<InputSignal<CodeLang>, 'lang'>;`); never `InputSignal<string>` cast on read (`this.language() as CodeLang`). Statically bound inputs (`kind="tip"`) are type-checked as their literal (`'tip'`), so a union of string literals accepts them; an input of another type (a number, a boolean) declares `@Attribute` (`@Attribute() @Property(0)`): then the static value is written into the attribute and converted by the component.
- **Module constants** used by one class become its members (private, or public if the template reads them); module level keeps only what is exported, shared, or state shared by every instance (counters, caches).
- **Component elements in TypeScript**: declare the project's component tags in `HTMLElementTagNameMap` (one `.d.ts`) instead of casting `querySelector`/`createElement` results; never type a component event listener by hand: `addEventListener` reads the `detail` from the class (`ElementEventMap`).
- **Typed routes**: the table of `@xaendar/router` is registered next to its `defineRoutes` (`declare module '@xaendar/router' { interface Register { readonly routes: typeof routes } }`, as `xd new --routing` writes it), so that `navigate`, `href`, `isActive`, `prefetch`, `back` and `@@routerLink` check their targets; never widen a target to `string` nor cast it to silence `No route matches "…"`: fix the target or the table. A guard, preload or `title` declared apart takes the path of its route from the root, held in a constant the route uses too (`const USER = 'users/:id'`, `{ path: USER, preload: { user } }`, `Preload<User, typeof USER>`), never a path written twice; an inline guard of the table whose return calls the router annotates it (`({ inject }): GuardResult => …`).
- **Static elements need no query**: a plain HTML element that is always there (not created by a block) is accessed directly when needed, `this.shadowRoot!.querySelector(…)` for the template, `this.querySelector(…)`/`this.children` for the light DOM, in `afterRender` or event handlers; no `@Query` signal for something static. Queries are for results that can change (elements in `@if`/`@for`), directive instances, element refs and templates.
- **Missing DOM APIs**: a global the TS DOM library lacks (`trustedTypes`, a `window` property) is declared by module augmentation in a `.d.ts` (`declare global { var trustedTypes: Factory | undefined; }`, or `interface Window { … }`), never read through a cast of `window`/`globalThis`.
- **Names**: no one-letter identifiers (variables, parameters, arrow callbacks, catch bindings, type parameters, `@for` items and aliases); only a `for` counter is `i` (`j`, `k` nested).
- **Strings**: never `+`/`+=`: template literals (`` `target <${element.localName}>` ``, `` out = `${out}${chunk}` ``).
- **`void`**: never `void this._load(id)`: a plain call, or `await` / `.then`/`.catch` when the promise must be handled.
- **Loops**: never `.forEach`. Arrays: indexed `for` (`for (let i = 0; i < items.length; i++)`, `const item = items[i]`); `Map`/`Set`: `for…of` on them. `map`, `filter`, `some`, `reduce` are fine.
- **Empty collections**: never create an empty array, `Map`, `Set` or object only to loop over or spread it, nor spread one that may be empty (several times slower than an `if`). A function whose collection may be missing returns `undefined`; the caller checks `?.length`/`?.size` on a `const`, then loops. Never `?? []`, `|| []`, `?? new Map()`, `...(x ?? [])`, `...(condition ? [item] : [])`, `...(x ?? {})`, `...(condition ? { key: value } : {})`, `...condition && { key: value }` (assign an optional member under an `if` instead), nor a bare `if (items)`.
- **Conditions** (classes and templates): never a condition and its negation tested separately (`if (x) … if (!x)`, `@if (x)` … `@if (!x)`): `if`/`else`, `@if`/`@else`. When `if` and `else` each hold one line, a ternary (`return x ? a : b;`, `x ? open() : close();`), unless a branch needs `throw`, `break`, `continue` or a lone `return`. One value compared with several constants: `switch (kind)` / `@switch (kind())` with `default` when needed, never separate `if`s or an `else if` chain (`@switch` also avoids the generated names shared by `@else if` branches).

Templates:
- **Opening tag order**: element ref (`#name`) → conditional structural directives (`@if (…) { *x(…) }`) → structural directives → conditional directives (`@if (…) { @@x(…) }`) → directives → conditional attributes/inputs → attributes/inputs (two-way bindings included), then `class.x`, then `style.x`, then `part.x` → conditional events → events. "Conditional" means any `@if`/`@else`/`@switch` in the tag. The last four groups keep this order in a directive's parentheses. Keep each conditional block to one group when you can; when branches need different groups, keep a single `@if`/`@else` in the position of its first group.
  ```html
  <button
    *exVisibleWhen(condition="{shown()}")
    @if (highlighted()) {
      @@exTint(color="#fde68a")
    }
    @@exTooltip(text="{hint()}" (opened)="track($event)")
    @if (locked()) {
      disabled
    }
    type="button"
    class="{`btn ${kind()}`}"
    @if (editable()) {
      (click)="edit()"
    }
    (focus)="select()"
  >
    Edit
  </button>
  ```
- **Spaces**: no spaces inside property-binding interpolations (`title="{title()}"`), one on each side in text ones (`{ title() }`), one after a control-flow keyword (`@if (x)`). Braces follow JavaScript: `{` on the keyword's line, `}` on its own, except `} @else {`, `} @empty {`, `} @placeholder {`, `} @catch (error) {`, `} @loading {`, `} @error (error) {`. The language server formats with these rules (Format Document; width `xaendar.format.printWidth`, default 120).
- **Line breaks** (never inside `<pre>`):
  - every element and block starts on its own line; an element containing elements puts each child on its own indented line and its closing tag on its own line; control-flow blocks are never inline;
  - an element with only text and interpolations stays on one line (`<span>{ total() } items</span>`) while short (~120 characters); otherwise the text goes on its own indented line, unless it touches both tags (`<x-card>Text</x-card>`), where it would gain visible spaces;
  - a long opening tag fills each line up to the width, next lines indented, `>`/`/>` on the last; one containing a conditional block has one item per line and `>`/`/>` on its own line;
  - whitespace-only text holding a line break is dropped: write `{ ' ' }` between elements on separate lines that need a space, and keep punctuation on the line of the element it follows (`<code>a</code>,`). A line break inside a text renders as a space.

## Verifying work

- `xd build` (or `/xaendar:check`) prints template errors in red prefixed `Xaendar:`, then type-checks the project as `tsc --noEmit` (`[TypeChecker] Type check failed`); a stylesheet that does not compile ends with `Build failed` and `[plugin xaendar] RolldownError: Failed to compile style - <path>`. Any of them fails it. In a workspace it builds and checks the libraries, not the project testing them (`xd start` checks that).
- `xd start` serves each file at once and type-checks it in the background with the templates: errors reach the terminal and the Vite overlay a moment later.
- `xd test` (or `/xaendar:test`) runs the specs in happy-dom, or in Chromium with a `test.browser` block at the root of `test` in `vite.config.ts` (see the test skill), printing the template errors of the components they import as `Xaendar:` blocks above the results.
- This plugin's language server reports template errors while editing; `xd build` stays the final check.
- Look up a message by grepping [references/errors/](references/errors/) for a distinctive part of its text (positions and paths are omitted there), then read only that entry (a `###` heading, its Cause and Fix).

## References

Read only the file a task needs; grep the large ones for the symbol or message instead of reading them whole.

- [references/template-syntax.md](references/template-syntax.md): the full template language, its limits, what does not exist
- [references/patterns.md](references/patterns.md): stores, async data, forms, lists, routing, HTML rendering, theming, DOM work, slots, overlays, focus, conflicting selectors, components created in code, lazy loading, libraries
- [references/ssr.md](references/ssr.md): server-side rendering, hydration, `@hydrate`, `@client`, static components, streaming, prerendering
- [references/compiler-extensions.md](references/compiler-extensions.md): writing a compiler extension (`defineExtension`, blocks, attributes, both generators, the editor hooks, `directives`, `checkModule`, `signalModules` and `xaendar.signals`, `compileWith`, `checkWith`, `checkModuleWith`), where a project finds them, what fails to load
- [references/i18n.md](references/i18n.md): translating an application (marking messages in templates and code, `xaendar.json`, `xd extract-i18n`, `xd import-i18n`, a build per language or the runtime mode, serving, the editor, the limits)
- [references/angular.md](references/angular.md): porting Angular components, directives and services
- `references/api/`, one `###` entry per export (symbols prefixed `_` exist only for compiled templates: never import them):
  - [core-decorators.md](references/api/core-decorators.md): `@WebComponent`, `@Property`, `@Model`, `@Attribute`, `@Reflected`, `@Event`, `@Query*`, `@HostAttribute`, `@HostListener`, `@Directive`, `TemplateRef`
  - [core.md](references/api/core.md): `CustomElement`, `customElementOf`, `createComponent`, `CustomDirective`, `StructuralDirective`, `Output`, option types, `onLeave`, `createScope`, `trustUrl`
  - [directives.md](references/api/directives.md): `@xaendar/directives` (`@@animation`, `@@sharedElement`, `@@virtualRows`, `@@class`, `@@style`, `@@componentOutlet`, `@@portal`, `@@rovingFocus`, `@@focusTrap`, `@@innerHtml`, `sanitizeHtml`; `@xaendar/directives/testing`: `rovingFocusHarness`, `focusTrapHarness` for the specs)
  - [forms.md](references/api/forms.md): `@xaendar/forms` (`FormAssociatedDirective`, `FormFieldDirective`, validators; `@xaendar/forms/testing`: `formFieldHarness`, `formHarness` for the specs)
  - [signals.md](references/api/signals.md): `@xaendar/reactivity` (the signals, with components and without) and the `@xaendar/signals` polyfill
  - [testing.md](references/api/testing.md): `@xaendar/core/testing` (`createFixture`, `whenStable`, `@defer` fixtures, `press`, `tab`, `focus`, `typeText` and the other keyboard, focus and input helpers, `getDirective` reading the directives of an element, `installFakeElementInternals` for form-associated components in happy-dom)
  - [di.md](references/api/di.md): `@xaendar/di` (`DIToken`, `@Provide`, `@Inject`, `@ProvideIn`, `inject`, `provideRoot`, `provideInitializer`, `resetRoot`, `disposeProviders`, `createInjector`, `provideOn`)
  - [http.md](references/api/http.md): `@xaendar/http` (`httpResource`, `HttpClient`, `HttpError`, `provideHttp` with `withInterceptors`, `withServerOrigin`, `withForwardedCookies`, the server: origin, cookies, transfer)
  - [i18n.md](references/api/i18n.md): `@xaendar/i18n` (`locale`, `setLocale`, `startI18n`, the formatters `formatNumber`, `formatCurrency`, `formatPercent`, `formatDate`, `formatRelativeTime`, `formatList`, `pluralCategory`, imported in templates with `@import`; `msg`, the messages of the code; `@xaendar/i18n/compiler`: the compiler extension giving templates `i18n`, `@plural` and `@select` and translating the `msg` of the code, `extractMessages`, `extractCodeMessages`, `findConflictingMessages`)
  - [router.md](references/api/router.md): `@xaendar/router` (`defineRoutes`, `provideRouter`, `Router`, `<xd-router-outlet>`, `navigate` with `data`/`force`/`queryHandling` and its outcomes, `href`, `isActive`, typed routes (`Register`, `RouteTarget`, `ActiveTarget`, `RouteParams`, `RoutePattern`, `RouteTitle`), the guards `canMatch`/`canActivate`/`canDeactivate` with `context.inject` and `RedirectCommand`, `redirectTo`, `preload` and `router.preloaded()` (`preloadKeep` with `withPreloadCache()` for back/forward), `keepAlive` with `withKeepAlive()` and `dropKeptPages()` (the page left kept with its state), `navigating()`, the error pages (`errorComponent`, `router.error()`, `notFound()`), scrolling and announcements, `title`/`meta`, view transitions, the features of `provideRouter` (`withGuards()`, `withAnnouncer()`, `withErrorComponent()`, `withTitle()`, `withHead()`, `withViewTransitions()`, `withPreloadCache()`), the `providers` of a route with `withRouteProviders()` (services scoped to a route, disposed of once it is left); `@xaendar/router/testing`: `startRouter`, `guardContext`, `preloadParent`, `checkRoutes`, `checkLinks`, `installFakeNavigation`, `FakeNavigation` for the specs; `@xaendar/router/compiler`: the compiler extension checking and completing the links)
  - [router-directives.md](references/api/router-directives.md): `@xaendar/router-directives` (`@@routerLink`: `href` with the base and `query`, `activeClass`/`exact`, `aria-current`, the options of `navigate`, elements that are no link; `@@prefetch`: the page of a link loaded on hover or when visible)
  - [build-tools.md](references/api/build-tools.md): `xaendarPlugin`, `buildLibrary`
  - [ssr.md](references/api/ssr.md): `@xaendar/ssr` (`renderPage`, `renderToStream`, `renderToString`), `@xaendar/ssr/dom`, `@xaendar/ssr/testing` (`renderFixture` in a `node` spec, `hydrateFixture`/`hydrateHtml` failing on any hydration difference, `loadServerHtml`, `observeHydration`)
- `references/errors/`: [template.md](references/errors/template.md) (`[Lexer]`, `[Parser]`, `[Transform]`), [type-check.md](references/errors/type-check.md) (`[TypeChecker]`), [build.md](references/errors/build.md) (build, Vite plugin, CLI), [runtime.md](references/errors/runtime.md) (browser, server, signals)
