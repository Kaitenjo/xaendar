# Server-side rendering API

## `@xaendar/ssr`

### renderPage (function)

```ts
renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage>
// RenderedPage of @xaendar/common: { readonly html: string, readonly status?: number, readonly location?: string, readonly headers?: Readonly<Record<string, string | string[]>>, readonly title?: string, readonly lang?: string, readonly dir?: string, readonly htmlAttributes?: Readonly<Record<string, string | undefined>>, readonly links?: readonly PageLink[], readonly meta?: readonly PageMeta[], readonly jsonLd?: readonly unknown[], readonly stream?: ReadableStream<string> }
// PageLink: { rel, href, hreflang?, as?, type?, media?, sizes?, crossorigin?, fetchpriority?, imagesrcset?, imagesizes?, integrity?, referrerpolicy?, title? }; PageMeta: { name?, property?, content }
```

Renders a page as `renderToString` does, at `options.url` (the path of the request with its query string) and `options.base` (the path of the `<base href>`, `/` by default), and gives its response: `html`, `status` (`200` unless the page's code set another), `location` of a redirect, `headers` (response headers by name, `Record<string, string | string[]>`: the ones the routes declare and the ones the guards and preloads give through `context.response`, the cookies the API of `@xaendar/http` sets, each `Set-Cookie` apart in an array), `title`, `lang`, `dir`, `links`, `meta`, `jsonLd`. The document of the page holds a `ServerPage` under `Symbol.for('xaendar.page')` (`url`, `base`, `signal`, `request`, `status`, `location`, `headers`, `title`, `lang`, `dir`, `links`, `meta`, `jsonLd`, `state`), which `@xaendar/router` fills for the route of the URL; its `state` joins `options.state` in the transfer state (a key set by both throws). The entry's `render(url)` returns it; `server.ts`, the dev server and `xd prerender` answer a redirect with its `Location` (a meta-refresh page when prerendered), any other page with its status and its head written into `index.html` (`fillPageTemplate` of `@xaendar/common`): the title in place of its `<title>`, `lang` on its `<html>`, each link in place of the `<link>` with the same `rel` and `hreflang`, each meta in place of the `<meta>` with the same `name` or `property`, the others added before `</head>` (read with `scanElements` of `@xaendar/common`, never a regular expression).

### renderToStream (function)

```ts
renderToStream<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage>
// the RenderedPage has stream?: ReadableStream<string> when something follows the page
```

As `renderPage`, without waiting for the `resource()`s declared with `stream: true` (and a `key`): an `@await` listing one still loading is written with its `@loading`, and `stream` gives its content (or its `@error`) once loaded, with the values it reads and a script putting it in place; the hydrated component adopts it, its loader never called in the browser. Send it with `streamPageTemplate(template, '<!--xd-ssr-->', page)` of `@xaendar/common`. The status, the headers and the title are fixed when the promise resolves. `options.signal` covers the parts too: once it aborts (or the stream is cancelled) the stream ends and the browser loads what is missing. No `stream` when the page waits for nothing or redirects.

### renderToString (function)

```ts
renderToString<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<string>
```

Renders a component to HTML on the server: its element with the attributes of its `@HostAttribute`, a `<template shadowrootmode="open">` holding its stylesheet and its template, and its end tag; the components it renders are written the same way, and a custom element the server does not define (`@import lazy`, other libraries) without shadow root. The component is constructed, `inputs` are assigned to their properties (by the name templates bind them with: the alias when one is declared, the property name of such an input refused; the `transform` applies), `onInit` runs and the template is rendered once. The custom directives of an element and the host directives of a component run up to `onInit`, their `@HostAttribute` written (not on a component the server does not render). Effects, `afterRender`, `onDestroy`, listeners, `@HostListener` and queries do not run; `createComponent` constructs without rendering; element refs are `undefined`. Structural directives run, the asynchronous ones are awaited, and a rejected one renders nothing.

Comments mark the dynamic parts for the browser (`<!---->` before interpolations, `<!--xd-if:0-->…<!--/xd-if-->`, `xd-switch`, `xd-for` with `<!--xd-item:KEY-->` per item, `xd-s` for structural directives, `xd-r` for a `@render` calling an expression; the last block of an element or of a shadow root has no closing comment, the browser appending its content): never strip them. `inputs` are written as JSON into `data-xd-inputs` on the element, which the browser assigns before the component renders; `options.state` into a `<script type="application/json" data-xd-state>` after it, read by `getTransferState`. Both carry JSON plus `undefined`, `NaN`, `±Infinity`, `bigint`, `Date`, `Map`, `Set`. No `style` attribute is written (a strict `Content-Security-Policy` blocks them): the inline style of each element becomes a rule of a `<style data-xd-style>` of its shadow root, after the stylesheet (the root's own, in one right before the root), the element holding `data-xd-style="<index>"`; a declaration whose value could end the rule is dropped, and the browser moves the declarations back into the elements when it hydrates them. Never match `style="` in the server HTML. The promise rejects when the class is not defined, when its module was not built for the server, when an input or a state value is a function, a symbol, an instance of another class or contains itself (the error names its path, e.g. `inputs.product.onSave`), or when the code of a component throws.

### RenderInputs (type)

```ts
RenderInputs<Component> = { [input of Component]?: its value }
```

The inputs `renderToString` sets, named like the properties declaring them with `@Property`: a wrong name or value fails the type check.

### RenderOptions (type)

```ts
{ readonly url?: string, readonly base?: string, readonly locale?: string, readonly state?: Readonly<Record<string, unknown>>, readonly nonce?: string, readonly signal?: AbortSignal, readonly request?: Request }
```

The options of `renderPage`, `renderToStream` and `renderToString`: `url` and `base` are the request's path and the `<base href>`'s path, read by `@xaendar/router`; `locale` is the language of the page (a BCP 47 tag the application has, chosen with `negotiateLocale` or `matchLocale` of `@xaendar/common`; a `RangeError` for what is no tag), which `locale()`, the messages and the formatters of `@xaendar/i18n` read for that page only, also after an `await`, and `lang` and `dir` default to; `request` is the Fetch `Request` being rendered (the generated `server.ts` and the dev server make it with `toPageRequest(url, headers)` of `@xaendar/common`), which the router gives its guards and preloads as `context.request`, and whose `signal` aborts the rendering too (the visitor who left); `state` is the transfer state of the page, a value per key, read by `getTransferState(key)` on the server during the render and in the browser from the page; `nonce` is the nonce of the `Content-Security-Policy` of the response, written on the inline script of the event contract and on every `<style>` (stylesheets and inline styles), a new one for each response: the same one goes in `script-src` and `style-src`, which then need no `'unsafe-inline'`; `signal` aborts the rendering (`AbortSignal.timeout(ms)`, the request's): the promise rejects with its reason, so a part never settling (a request without a timeout) holds neither the response nor the page; aborted before the call, no component code runs; what the page awaits is not cancelled (pass the same signal to the entry's requests), but once it settles the parts that waited for it render nothing, as the ones of a page that failed (no component connected, no `onInit`; an asynchronous initializer already running may still create a value, which nothing disposes of).

## `@xaendar/ssr/dom`

### loadServerDom (function)

```ts
loadServerDom(): void
```

Installs the `HTMLElement` and the `customElements` of the server DOM on `globalThis`, keeping the ones already there. It must run before `@xaendar/core` and the components are evaluated: the entry of the server calls `loadSignals()` and `loadServerDom()`, then loads `@xaendar/ssr` and the components with `import()`. The server DOM has no `document` and no `window`. A class defined again with the tag and the name of the previous one replaces it (module re-evaluated by the dev server). Built for production, it throws when another application (its own copy of the packages) already installed the server DOM in the process: one process or worker thread per application.

## `@xaendar/ssr/testing`

The helpers of the specs of a project with `ssr`, where `xd test` compiles every component for the browser and for the server. Never imported by application code.

### renderFixture (function)

```ts
renderFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly contract?: boolean, readonly providers?: InjectorProvidersOf<Values> }): Promise<ServerFixture>
// ServerFixture: { readonly html: string, readonly page: RenderedPage, readonly warnings: readonly string[], markup(): string }
```

`renderPage` for a spec of the `node` environment (`// @vitest-environment node` on its first line), where `xd test` installs the server DOM: `html` is the page without the inline script of the event contract (`contract: true` keeps it), `page` the `RenderedPage`, `warnings` what was written with `console.warn` while it rendered (still written; fixtures rendered at the same time, as with `Promise.all`, each get the warnings of all: render them one after another to check each one's), `markup()` the HTML without the comments marking the blocks. Write `html` with `toMatchFileSnapshot` to hydrate it in a happy-dom spec with `hydrateHtml`.

### stripMarkers (function)

```ts
stripMarkers(html: string): string
```

Removes the comments of the blocks (`<!---->`, `<!--xd-if:0-->`, `<!--/xd-for-->`, …) from server HTML; other comments stay.

### hydrateFixture (function)

```ts
hydrateFixture<Component extends CustomElement, const Values extends readonly unknown[] = []>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions & { readonly mismatches?: 'throw' | 'report', readonly providers?: InjectorProvidersOf<Values> }): Promise<HydrationFixture<Component>>
// HydrationFixture<Component> = ComponentFixture<Component> & { readonly serverHtml: string, readonly report: HydrationReport }
```

In a happy-dom spec: renders the component on the server (in the test's DOM, so `typeof window` is defined), loads the HTML without constructing anything, hydrates it in a `<div>` of the `body`, waits for `whenStable`. With `mismatches: 'throw'` (default) any difference rejects with one error listing them all, the component destroyed: a hydration warning (`Xaendar: the server rendered…`), a node created or removed, a text or an attribute written again (no warning in the browser for those), an error thrown or reported (`cause` the first). `'report'` resolves, the differences in `fixture.report`. The fixture is a `ComponentFixture` (`query`, `whenStable`, `destroy`; `destroyFixtures` destroys it), but `setInputs` throws: assign `fixture.element.x = …` instead. Fixtures hydrated at the same time (`Promise.all`, `hydrateHtml` too) each get the warnings of all, so a difference in one fails the others under `'throw'`: hydrate them one after another to check each; an error thrown in a microtask goes to the fixtures hydrating when it was queued. Out of reach: a hydration delayed by a trigger (`@hydrate`, `ssr: { hydrate }`), the replay of the recorded events, the pages of `<xd-router-outlet>`: check those with `xd start` or Playwright.

### hydrateHtml (function)

```ts
hydrateHtml<Component extends CustomElement = CustomElement>(html: string, options?: { readonly mismatches?: 'throw' | 'report', readonly target?: Element }): Promise<HydrationFixture<Component>>
```

The second half of `hydrateFixture`, for HTML rendered elsewhere (a `node` spec's `renderFixture` saved with `toMatchFileSnapshot`, imported with `?raw`). The root is the first element that is no `<style>`/`<script>`; it rejects when its tag is not defined: import the class of the component as a value (an `import type`, or a class only used as a type, is erased and nothing would hydrate). `target` is the connected element the HTML goes into (default a `<div>` of the `body`, removed with the fixture).

### HydrationReport (type)

```ts
{ readonly mismatches: readonly HydrationMismatch[], readonly errors: readonly unknown[] }
// HydrationMismatch:
//   | { kind: 'warning', message } | { kind: 'text', node: CharacterData, server, browser }
//   | { kind: 'attribute', element, name, server: string | null, browser: string | null } | { kind: 'created' | 'removed', node, parent }
```

Warnings first, then the nodes created and removed (in the order of the changes within each shadow root), then the texts and attributes differing at the end. Left out: the marker comments the hydration removes, the `data-xd-*` attributes of the server, the inline style written back in place of `data-xd-style` with the declarations of its rule, nodes inside a created node, the `@placeholder` of a `@client` (or of a `@defer` whose trigger fires) replaced by the block's nodes, though a text or attribute written in an adopted `@placeholder` before it goes is still a difference. The `server` value of `style` is the declarations of the rule the server moved it into (`null` for none): another inline style in the browser is a difference.

### loadServerHtml (function)

```ts
loadServerHtml(html: string, target: ParentNode = document.body): Element
```

Puts server HTML in the document as a browser parses it: no custom element constructed, no script run, declarative shadow roots attached (happy-dom attaches none), the event contract removed, the transfer-state scripts first. Returns the root, which hydrates once its class is defined.

### observeHydration (function)

```ts
observeHydration(...roots: Node[]): () => HydrationReport
```

Watches the roots and their shadow roots, the hydration warnings and the errors, until the returned function is called, which stops and returns the report. Observations overlapping each get every warning written while they run, and the errors of the microtasks queued meanwhile (thrown, as they would be, once none of those runs); `console.warn` and `queueMicrotask` are put back once the last one stops, in any order. Start it after `loadServerHtml` and before defining the components (`await import('./page.xd.component')`), stop it after `await whenStable()`.
