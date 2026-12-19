# Server-side rendering API

## `@xaendar/ssr`

### renderPage (function)

```ts
renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage>
// RenderedPage of @xaendar/common: { readonly html: string, readonly status?: number, readonly location?: string, readonly title?: string, readonly lang?: string, readonly links?: readonly PageLink[], readonly meta?: readonly PageMeta[] }
// PageLink: { rel, href, hreflang? }; PageMeta: { name?, property?, content }
```

Renders a page as `renderToString` does, at `options.url` (the path of the request with its query string) and `options.base` (the path of the `<base href>`, `/` by default), and gives its response: `html`, `status` (`200` unless the page's code set another), `location` of a redirect, `headers` (response headers by name, `Record<string, string | string[]>`: the ones the routes declare and the ones the guards and preloads give through `context.response`, each `Set-Cookie` apart in an array), `title`, `lang`, `links`, `meta`. The document of the page holds a `ServerPage` under `Symbol.for('xaendar.page')` (`url`, `base`, `signal`, `request`, `status`, `location`, `headers`, `title`, `lang`, `links`, `meta`, `state`), which `@xaendar/router` fills for the route of the URL; its `state` joins `options.state` in the transfer state (a key set by both throws). The entry's `render(url)` returns it; `server.ts`, the dev server and `xd prerender` answer a redirect with its `Location` (a meta-refresh page when prerendered), any other page with its status and its head written into `index.html` (`fillPageTemplate` of `@xaendar/common`): the title in place of its `<title>`, `lang` on its `<html>`, each link in place of the `<link>` with the same `rel` and `hreflang`, each meta in place of the `<meta>` with the same `name` or `property`, the others added before `</head>` (read with `scanElements` of `@xaendar/common`, never a regular expression).

### renderToString (function)

```ts
renderToString<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<string>
```

Renders a component to HTML on the server: its element with the attributes of its `@HostAttribute`, a `<template shadowrootmode="open">` holding its stylesheet and its template, and its end tag; the components it renders are written the same way, and a custom element the server does not define (`@import lazy`, other libraries) without shadow root. The component is constructed, `inputs` are assigned to their properties (by property name, not alias; the `transform` applies), `onInit` runs and the template is rendered once. Effects, `afterRender`, `onDestroy`, listeners, `@HostListener`, custom and host directives and queries do not run; `createComponent` constructs without rendering; element refs are `undefined`. Structural directives run, the asynchronous ones are awaited, and a rejected one renders nothing.

Comments mark the dynamic parts for the browser (`<!---->` before interpolations, `<!--xd-if:0-->…<!--/xd-if-->`, `xd-switch`, `xd-for` with `<!--xd-item:KEY-->` per item, `xd-s` for structural directives; the last block of an element or of a shadow root has no closing comment, the browser appending its content): never strip them. `inputs` are written as JSON into `data-xd-inputs` on the element, which the browser assigns before the component renders; `options.state` into a `<script type="application/json" data-xd-state>` after it, read by `getTransferState`. Both carry JSON plus `undefined`, `NaN`, `±Infinity`, `bigint`, `Date`, `Map`, `Set`. No `style` attribute is written (a strict `Content-Security-Policy` blocks them): the inline style of each element becomes a rule of a `<style data-xd-style>` of its shadow root, after the stylesheet (the root's own, in one right before the root), the element holding `data-xd-style="<index>"`; a declaration whose value could end the rule is dropped, and the browser moves the declarations back into the elements when it hydrates them. Never match `style="` in the server HTML. The promise rejects when the class is not defined, when its module was not built for the server, when an input or a state value is a function, a symbol, an instance of another class or contains itself (the error names its path, e.g. `inputs.product.onSave`), or when the code of a component throws.

### RenderInputs (type)

```ts
RenderInputs<Component> = { [input of Component]?: its value }
```

The inputs `renderToString` sets, named like the properties declaring them with `@Property`: a wrong name or value fails the type check.

### RenderOptions (type)

```ts
{ readonly url?: string, readonly base?: string, readonly state?: Readonly<Record<string, unknown>>, readonly nonce?: string, readonly signal?: AbortSignal, readonly request?: Request }
```

The options of `renderPage` and `renderToString`: `url` and `base` are the request's path and the `<base href>`'s path, read by `@xaendar/router`; `request` is the Fetch `Request` being rendered (the generated `server.ts` and the dev server make it with `toPageRequest(url, headers)` of `@xaendar/common`), which the router gives its guards and preloads as `context.request`; `state` is the transfer state of the page, a value per key, read by `getTransferState(key)` on the server during the render and in the browser from the page; `nonce` is the nonce of the `Content-Security-Policy` of the response, written on the inline script of the event contract and on every `<style>` (stylesheets and inline styles), a new one for each response: the same one goes in `script-src` and `style-src`, which then need no `'unsafe-inline'`; `signal` aborts the rendering (`AbortSignal.timeout(ms)`, the request's): the promise rejects with its reason, so a part never settling (a request without a timeout) holds neither the response nor the page; aborted before the call, no component code runs; what the page awaits is not cancelled (pass the same signal to the entry's requests), but once it settles the parts that waited for it render nothing, as the ones of a page that failed (no component connected, no `onInit`; an asynchronous initializer already running may still create a value, which nothing disposes of).

## `@xaendar/ssr/dom`

### loadServerDom (function)

```ts
loadServerDom(): void
```

Installs the `HTMLElement` and the `customElements` of the server DOM on `globalThis`, keeping the ones already there. It must run before `@xaendar/core` and the components are evaluated: the entry of the server calls `loadSignals()` and `loadServerDom()`, then loads `@xaendar/ssr` and the components with `import()`. The server DOM has no `document` and no `window`. A class defined again with the tag and the name of the previous one replaces it (module re-evaluated by the dev server).
