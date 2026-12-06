---
paths:
  - "packages/ssr/**"
---

# @xaendar/ssr

Runtime of the server rendering: `renderToString` and the helpers `ssr-compiler` code calls (`_ssr*`, `_escape*`, `_defineServerRender`). `@xaendar/core` and `@xaendar/internals` are exact peers (one copy of their module state); it uses core's `_` internals (`core.md`, Contract with `@xaendar/ssr`). Built with Vite, run by Node.

## Server DOM

- `loadServerDom()` (`@xaendar/ssr/dom`) installs a minimal `HTMLElement`, `customElements`, `CustomElementRegistry` (`initialize` does nothing: the server builds no tree) and the native classes as that `HTMLElement` (so `customElementOf` gives `CustomElement`), keeping existing ones. It runs before core is evaluated: nothing under `src/dom` imports core. `ServerElement.setAttribute` throws an `InvalidCharacterError` for the names the browser rejects (empty, white space, `NULL`, `/`, `=`, `>`), since the start tag writes a name as it is.
- `ServerElement.style` and `classList` are `ServerAttributeModel`s: the attribute is parsed once, changes are made to the model and written when the attribute is read (`getAttribute` calls `_flush`, `setAttribute`/`removeAttribute` call `_drop`), its place among the attributes taken at the first change; parsed and written at each key, a user's style of thousands of declarations took quadratic time per request.
- A customized built-in element is found by `is`, written as the first attribute; without template `_renderComponent` writes `data-xd-client` instead of a shadow root; a void root gets no end tag.
- A component of a scope is found in the scope's registry and constructed with `constructInRegistry` (`ServerHTMLElement` keeps the construction's registry as `customElementRegistry`); markers as in `template-runtime.md`. Registries replace a class only for one of the same file (`isSameSource`).
- The tree, for code walking it as in the browser (`@xaendar/di`, which `ssr` never imports): `_renderComponent` sets `parentNode` of a constructed component, before `onInit`, and `_ssrStartTag` the one of a native element, before its directives start (so a directive injects from its element), to `ServerRuntime.parent`: a `ServerDocument` per page (`nodeType` 9) for the root, the host's `ServerShadowRoot` (`nodeType` 11, `parentNode` `null`, `host`) while its template renders (`_renderInTree`), the component whose light DOM is written between `_ssrEnterLightDom` and `_ssrLeaveLightDom`. Native elements and client-only components are never parents. The async part of `_ssrStructural` renders with the parent captured, `_ssrTry` puts it back when its content throws. A DOM a test emulates keeps its read-only `parentNode` (`instanceof ServerElement`). `ServerElement.isConnected` and `nodeType` are prototype getters: connected once the parents, from a shadow root to its host, reach the `ServerDocument`, so code in a constructor or a field initializer finds a component not connected, as a browser's `createElement` does.

## Running component code

- Component code runs inside `_runOnServer(runtime, fn)` with the page's runtime (`_createServerRuntime`): `effect()` (of the components and the standalone one) does nothing, `createComponent()` constructs without rendering, `getTransferState` reads that page's state, so concurrent renders share nothing; async parts capture the runtime and run in it again. Never run on the server: effects, `afterRender`, `onDestroy`, listeners, `@HostListener`, host directives, a component's custom directives, queries; element refs are `undefined`.
- `_ssrStartTag` applies a native element's custom directives (own, then the selected branches') after its bindings: construct, setters, `onInit`, `_applyHostAttributes`, each with its `order`; never `DIRECTIVE_CONNECT` (listeners, host effects). A `ServerElement.innerHTML` set there is written unescaped right after the start tag.

## Writing components

- `_renderComponent` order: construct, bind inputs, start its injector (`startInjector` of `utils/injector-start`: the function `@xaendar/di` installs on `globalThis[Symbol.for('xaendar.connected')]`, if any; never import `@xaendar/di`; given a runner putting each initializer in the page's runtime, so that the ones after an asynchronous one read its transfer state), `onInit` (`connectComponent`; a component whose start gives a promise, `waitForConnection` of di, runs it and is written later, as an async part of the output rendered with the captured runtime, styles and parent, its light DOM written meanwhile; a rejection fails the page), reserve the start tag, write the declarative shadow root, apply host attributes and a non-`load` trigger (`data-xd-hydrate`), fill the start tag. The shadow root is `<template shadowrootmode="open">` plus the options of the `ServerShadowRoot` the element attached (no slot is assigned on the server), holding one `<style>` of the stylesheets, the slot for the `<style data-xd-style>`, then the render.
- `_ssrIsland` always writes its bound inputs into `data-xd-inputs` by property name. A custom element without class or server render is a plain element. `_ssrClientComponent` (`ssr: { render: false }`) constructs nothing (its class may be missing): attributes, inputs only in a static template (`data-xd-inputs`), plus `data-xd-client`; such a root uses `_writeClientRoot`.
- `renderToString` first starts the root of the page's `ServerDocument` (`startInjector`, its promise awaited), then writes the root's `data-xd-inputs` and `options.state` (`<script type="application/json" data-xd-state>`, core's `_stringifyState`) before running component code, then the event contract right after the root, before the state, with the events of `render.events` and `@HostListener`. `eventContract` is written as its own text: it reads nothing outside its parameters. `options.nonce` goes on that script and on every `<style>`.
- Once the page is written or failed, `renderToString` disposes of the injectors (`disposeInjectors`: the elements in `ServerRuntime.started`, the last first, then the document, through di's `Symbol.for('xaendar.disposed')`; a throw is written with `console.error`), since the server destroys no component.
- The parts of an output are waited for all at once (`flatten`, `settle` of `server-styles`, `Promise.all`), never one after another: a part rejecting while an earlier one is pending would have no handler and end Node (`unhandledRejection`) instead of failing the page.
- `_ssrTry` renders into its own output, kept with `<!--xd-t:0-->` or replaced by the `@catch` with `<!--xd-t:1-->` when it throws, components' code included.

## Inline styles

No `style` attribute is written in a page: `writeStartTag` moves it into a rule of the current tree's `ServerStyles` (`ServerRuntime.styles`: the shadow root rendering, swapped by `_renderInTree`; for the page around the root, written before it), the element holding `data-xd-style="<index>"`; equal blocks share a rule. Outside a page (helpers called by themselves) no runtime has `styles`: the attribute stays.

- `addStyleRule` keeps only declarations whose name is a property and whose value cannot end the rule (`staysInDeclaration`; nor holds a `url(` without quotes CSS reads as a bad URL, ended at its first `)` whatever the quotes, its name found with its escapes decoded, never after `#` or `@`, which make it a hash or an at-keyword: `findUrlEnd`), since a user value could restyle the page.
- The selector `:is([data-xd-style="N"],#a#b#c#d#e)` has the specificity of five IDs, standing for the attribute (never `!important`).
- The slot is filled after the render (`writeShadowStyles`): a string, or a promise settling once the async parts are rendered.

## Serialization and specs

- Serialization follows `@xaendar/internals`: texts escape `& < >` (`null`/`undefined` empty), attributes `& " < >` (`null`/`undefined` not written), raw text elements only neutralize their end tag, each piece by itself (`escapeRawTextPiece`: the `/` of a `</` or one that pieces side by side could turn into it), void elements get none, a `\n` follows the start tag of `pre`, `textarea`, `listing`. Dynamic parts are marked with core's `_SSR_MARKERS`.
- End-to-end specs compile real templates: `render-to-string.spec.ts` and `hydration/hydration.spec.ts` (both generators, happy-dom). A new template construct needs a case in both.
