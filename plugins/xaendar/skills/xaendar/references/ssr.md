# Server-side rendering


A project created with `xd new --ssr`, or declaring `"ssr": { "entry": "src/entry-server" }` in `xaendar.json` (without extension), renders each page on the server as declarative shadow roots, which the browser shows before the scripts load; then each component hydrates: it adopts the nodes of the server instead of creating them, and binds its effects, listeners and directives to them. On the server the effects never run, `this.effect()` and the standalone `effect()` alike, while the custom directives of a native element do up to `onInit` (properties, `onInit`, `@HostAttribute`): a directive filling its element with `innerHTML` writes it in `onInit` only when `typeof window === 'undefined'`, so the server writes the content into the HTML, and keeps the assignment in its effect for the browser, where it runs once.

```ts
// src/entry-server.ts
import { loadSignals } from '@xaendar/signals';
import { loadServerDom } from '@xaendar/ssr/dom';

loadSignals();
loadServerDom();

// Loaded afterwards: a static import would be evaluated before the two calls
const { renderPage, renderToString } = await import('@xaendar/ssr');
const { ProductPageComponent } = await import('./product-page/product-page.xd.component');
const { MyAppRootComponent } = await import('./my-app-root/my-app-root.xd.component');

// url: the path of the request with its query string (/products/42?ref=mail), the same in xd start, server.ts and xd prerender
export function render(url: string): Promise<string> {
  const productId = /^\/products\/(\w+)$/.exec(new URL(url, 'http://localhost').pathname)?.[1];
  // Gives up after 10 s, as the generated entry: a request never answered then holds neither the response nor the page
  const options = { signal: AbortSignal.timeout(10_000) };
  return productId ? renderToString(ProductPageComponent, { productId }, options) : renderToString(MyAppRootComponent, undefined, options);
}
```

With `@xaendar/router`, render the root at the URL instead, with the same providers as `main.ts`, and return the page with its response:

```ts
const { provideRoot } = await import('@xaendar/di');
const { defineRouterOutlet, provideRouter } = await import('@xaendar/router');
const { routes } = await import('./app.routes');
await provideRoot(provideRouter(routes, withGuards())); // the same features as main.ts
defineRouterOutlet();

export function render(url: string, request?: Request): Promise<RenderedPage> {   // RenderedPage of @xaendar/common; request: the Fetch Request of the page, read by the router's guards and preloads
  return renderPage(MyAppRootComponent, undefined, { url, request, signal: AbortSignal.timeout(10_000) });
}
export { routes };                                              // read by xd prerender with "prerender": true
export const prerenderParams = { '/products/:id': async () => (await listProducts()).map(({ id }) => ({ id })) };
```

- The constructor, the field initializers and `onInit` run on the server, where `document` and `window` do not exist: check `typeof document !== 'undefined'`, or move the code to `afterRender` or an effect, which run in the browser only. Template expressions read the browser globals through `globalThis`, so there they get `undefined` instead of throwing. The initializers of `@xaendar/di` run there too: the root's before each page renders (the async ones awaited), a component's before its `onInit`, each in the runtime of the page (`getTransferState` reads its state), the ones after an asynchronous initializer too; code after an `await` inside one initializer does not.
- Modules are evaluated once per server process: a store is shared by every request. Keep the state of a request in the components, pass it as inputs from the entry, or put it in the transfer state.
- Start the server and the browser from the same state (read storage, the date or random values in an effect created in `afterRender`, which runs after the hydration), or the page changes when the scripts load. The inputs given to `renderToString` reach the browser by themselves (`data-xd-inputs`, assigned before the component renders). Data the entry fetches go into the transfer state, read with the same code on both sides; the render does not wait for a request started by a component, so the entry fetches first:
  ```ts
  // entry-server.ts
  const product = await fetchProduct(productId);
  return renderToString(ProductPageComponent, { productId }, { state: { [`product:${productId}`]: product } });

  // product-page.xd.component.ts
  public onInit(): void {
    const product = getTransferState<Product>(`product:${this.productId()}`);
    if (product) {
      this.product.set(product);
    } else {
      fetchProduct(this.productId()).then(loaded => this.product.set(loaded));
    }
  }
  ```
- Inputs and transfer state are JSON plus `undefined`, `NaN`, `±Infinity`, `bigint`, `Date`, `Map`, `Set`: pass the data a function, a class instance or a `trustHtml()` value (symbol key) is built from, and build it in the component.
- The HTML holds comments marking its dynamic parts for the browser, which adopts the nodes by them: keep them (no minifier stripping comments).
- A block the browser renders otherwise than the server (another branch, other `@for` keys, another structural outcome) is emptied and rendered again with a `console.warn`; the rest stays adopted. A node the server did not render, or rendered elsewhere (comments a proxy stripped), is created with what follows it in its parent, up to the end of the next block the server rendered. A component rendered inside another one hydrates once its parent has adopted it and set its inputs; one whose class is defined later keeps the inputs its parent sets in the properties of its element, which it reads once defined, as in the browser.
- Load the bundle with `<script type="module">` without `async` (as `xd new` writes it), which runs once the page is parsed: a class already defined when the parser reaches the root (an `async` bundle, a classic script before the root) constructs it before its attributes and its declarative shadow root exist, so it renders again from scratch without its server inputs (a `console.warn` in development).
- Events before the hydration: `renderToString` writes an inline script after the root of the page, the event contract, which records what the user does inside the root of the page until the runtime is there (on the root and on every shadow root under it, since `change` and `submit` are not `composed`; an event outside the root is left to the other scripts of the page, which already handled it). Once the components holding the targets are hydrated the events are replayed, in order, their default action prevented; an event on a node that no longer exists is dropped. A click arrived before the scripts fires `interaction` too. A `submit` is prevented only for a form that is, or is inside, an element with `(submit)` in its template or a `@HostListener('submit')` on it (of its component, a directive or a host directive; `data-xd-submit`): any other form leaves the page, and a link whose `(click)` calls `preventDefault()` is followed. The contract records the events of the `@HostListener` of components, directives and host directives too. A strict `Content-Security-Policy` blocks the script, and the page works losing those events, unless `renderToString` gets the `nonce` of the response, which it writes on every `<style>` too (the stylesheets and the inline styles of the elements, never written as `style` attributes); a prerendered page gets its policy from `"csp"` in the `ssr` of `xaendar.json`: `xd prerender` writes it into each page as a `<meta http-equiv="Content-Security-Policy">` first in its `<head>` (after a `<meta charset>` heading it), adding to `script-src` and `style-src` the hashes of the inline `<script>` and `<style>` of the page, their line breaks read as the browser reads them.
- Hydrating later: `@WebComponent({ selector, ssr: { hydrate: 'visible' } })` (`load` default, `idle`, `visible`, `interaction`, `never`) makes the elements of a component rendered on the server wait for the trigger (written by the server in `data-xd-hydrate`); meanwhile its HTML stays inert, and `click`, `input`, `submit`, `keydown`… on it are recorded (a `submit` prevented) and replayed once it hydrates. In a template, a block decides for its content and the components in it, before their option:
  ```html
  @hydrate (interaction, when reviewsOpen()) {
    <app-reviews product="{product().id}" />
  }
  ```
  Triggers: `load`, `idle`, `visible`, `interaction`, `when <expression>` (only in `@hydrate`), comma-separated, the first one firing wins. `never` stands alone and skips the hydration for good: no event is recorded, so links and forms work as plain HTML, and the modules of the components only a `@hydrate (never)` renders are never requested, so it is how a single part of a page stays static. With `ssr: { hydrate: 'never' }` the code stays in the bundle, since what the browser creates renders as usual, and a `@hydrate` holding the element hydrates that instance: the template always wins over the decorator. The modules of the components only the content renders become chunks of their own, loaded when a trigger fires. Until then the code of the content does not run: it shows the HTML of the server even when the state changes, and the current state once hydrated, the parts that changed rendered again without warnings. `visible` and `interaction` watch the elements the server rendered: content that cannot render one (a text, a `@client` without a `@placeholder` holding an element) is a compile error, while a block that renders nothing in the end waits for `idle` in their place. When the modules fail to load, the error is thrown as an uncaught one, reaching the `error` event of `window`, and the content stays inert. In a page rendered in the browser the block is as if it were not there: triggers do not count, and the content renders once its modules are loaded. Never declare `"sideEffects": false` in the `package.json` of the app: templates and `@hydrate` import component modules for their side effect (the definition).
- Content depending on what exists only in the browser goes in a `@client` block, with an optional `@placeholder`:
  ```html
  @client {
    <app-notify-button />
  } @placeholder {
    <p>Loading…</p>
  }
  ```
  The server writes the placeholder, the browser replaces it while the component hydrates. A module imported only for the content is not loaded on the server, so it may read `document` when it is evaluated, unless other code imports it. `xd start`, `xd build`, `xd prerender` and the editor warn about an expression the server renders reading a global only the browser has (`document`, `window`, `localStorage`…): move it to `@client`, or check the name with `typeof` in the same expression. In a project without `ssr`, `@hydrate`, `@client` and the `ssr` option of `@WebComponent` are a compile error, in `xd start`, `xd build` and the editor, which does not propose the blocks either. The editor reads `ssr` from `xaendar.json`: without the file it reports neither, and proposes the blocks.
- A whole component only the browser renders declares `@WebComponent({ selector, ssr: { render: false } })`, the decorator form of `@client`: the server writes its empty element (`data-xd-client`), runs none of its code and leaves its module out of the templates rendering it, so a library reading `window` when imported does not stop the page, unless other code imports the module. The browser renders it while its parent hydrates, inputs set first, or by itself in a static template. A `hydrate` trigger next to it delays this render; `never` is not allowed. It has no placeholder: use `@client { … } @placeholder { … }` at the tag for one.
- Static components: with `"staticComponents": true` in the `ssr` of `xaendar.json` (default `false`), `xd build` and `xd prerender` leave out of the bundle of the browser the components they can prove do nothing there, which stay the HTML of the server, their elements never defined; the dev server keeps every component. Turn it on in a multi-page application (the server renders each page, a link loads another one), not in a single-page one: its router creates the pages in the browser, so almost nothing is static. A component is interactive with a class decorator other than `@WebComponent` (`@Provide`), `@WebComponent` options given through a spread or an expression, `@Event`, `@Query`, `@HostListener`, `hostDirectives`, `onInit`, `afterRender`, `onDestroy`, a constructor running code, `signal()`, `effect()`, `createComponent()`, a read of a browser global or of a signal of a module, or a field initialized by a function of the application; with a listener, a directive, an element ref, `@hydrate`, `@client`, a foreign custom element or `@import lazy` in its template; with code running when its module is evaluated (a directive or another decorated class it declares, a static block, a static field computed by code), or an import reading its module from the code (not `import './x.xd.component'`, specs and the server entry), which keeps everything it renders in the bundle too; with a function, a constant, an enum or a directive the template of an interactive component imports from its module (not `@import lazy`); when an interactive component binds a signal to one of its inputs, or renders it in a block depending on a signal, in a `<template>` or in a `@client`; and so is everything such a component renders, at any depth (a page rendered by a router keeps all its components in the bundle). Inputs, `computed`, `@HostAttribute` and the methods the template calls do not count. Known limit: a component holding `@xaendar/di` initializers or `waitForConnection` inside a static one waits for its definition and never starts: give the static one `ssr: { static: false }`. Prefer a `computed` to `onInit` for derived data: `onInit` keeps the component in the bundle.
- A static component can render interactive ones: the server writes the inputs into their `data-xd-inputs`, visible in the HTML, and they hydrate by themselves. Passing them an input whose declared type cannot be written (function, class instance, symbol key as `SafeHtml`, `any`, `unknown`) makes the static component interactive. `ssr: { static: false }` keeps in the bundle what the build cannot see: a script calling a method of the element, `customElements.whenDefined()`, `:defined` in a stylesheet. `xd build --static-report` tells what keeps each component in the bundle (nothing to report with the search off). `bootstrap.ts` imports the root for its effects (`import './app/app.xd.component';`), or the root stays in the bundle with everything it renders.
- Bound `value`/`checked` attributes never overwrite a field the user edited before the page hydrated. A directive writing `value` itself (see Forms) skips its first write when `element.value !== element.defaultValue`.
- Nest elements as the HTML parser builds them (no block element inside `<p>`, a `<tbody>` between `<table>` and `<tr>`): the parser closes or adds elements, and the HTML of the server shows another tree: the hydration creates the browser's elements and removes what the server rendered in their place, with a warning (`… the browser does not render, which it removes …`).
- `"sitemap": "https://example.com"` in `ssr` makes `xd prerender` write `dist/client/sitemap.xml` (the pages written, no redirect, no page answering an error); `"redirects": "_redirects"` (Netlify, Cloudflare Pages: `from to status` lines, after the rules the build holds) or `"json"` (`redirects.json`, `[{ from, to, status }]`) writes the redirects of the routes for the host instead of a page sending there, so the host answers the real status (the redirect of `/` keeps its page too, over the `index.html` of the build; `_redirects` refuses a redirect holding a space, or a path with `*` or a `:segment`).
- `xd start` renders on the server; `xd build` builds `dist/client`, then the server into `dist/server`; `npm run serve` runs the generated `server.ts`; `xd prerender` writes the routes listed in `"prerender": ["/", "/about"]` (or, with `"prerender": true`, every route of the `routes` the entry exports, `:name` segments filled by its `prerenderParams['/pattern']()`, a pattern without one skipped with a warning, a route with `prerender: false` left out with the routes nested in it (a page of the signed-in user), plus the `404.html` of the folder of each route holding a `**` route answering 404: `404.html` for the first level, `it/404.html` for one nested in `:lang`, filled by `prerenderParams`; static hosts serve the closest; a warning when another route than `**` answers `<path>/__xd-not-found__`, as a `:slug` sibling does) as HTML files: a redirect as a meta-refresh page, a 4xx with a warning, a 5xx stopping the command;, replacing `dist/client/index.html` too, each with the policy of `"csp"` and the hashes of its inline elements when set: serve a prerendered build from a static host.
- `xd new my-app --ssr` writes `src/entry-server.ts` (exports `render(url)`, built on `renderPage` at that URL, giving up on a page after `RENDER_TIMEOUT`, 10 s, through `signal`), `server.ts` (`node:http` and `toSameOriginPath`, `toPageRequest`, `fillPageTemplate` of `@xaendar/common`; it gives `render(url, request)` the request made by `toPageRequest(url, request.headers)`, so that guards and preloads read its cookies and headers, and answers the page's `headers`; it answers the page's status and title, a redirect with its `Location`, a page failing with the root component and 500; it serves a file of `dist/client` its path names, a 404 for a missing `.js`, `.css`…, and renders any other path, `/users/john.doe` included), `"ssr": { "entry": "src/entry-server" }` in `xaendar.json` (the entry without extension) and `<!--xd-ssr-->` in `index.html` in place of the root component.
