import type { RenderedPage } from '@xaendar/common';
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import { renderInPageLocale } from '../utils/page-rendering/page-rendering.util';

/**
 * Renders a page on the server, the HTML of its root component with the status, the redirection, the title, the language
 * and the links and metas of the head the code of the page sets (see `RenderedPage` of `@xaendar/common`), which `render(url)` of a server entry gives back. The HTML
 * is the one of {@link renderToString}: its element, with the attributes `@HostAttribute` writes on it, and its
 * shadow root as a declarative shadow root (`<template shadowrootmode="open">`), holding its stylesheet and its template,
 * the components it renders rendered the same way. A browser shows it before any script runs.
 *
 * The component runs as in the browser up to its render: it is constructed, its inputs are set by assigning their
 * properties, as code outside Xaendar sets them, then `onInit` runs and its template is rendered, reading each signal
 * once. Its effects, the ones of `this.effect()`, do not run, a component it creates with `createComponent` is not
 * rendered and its events are not listened to: the browser does it all. The custom directives of an element, and the
 * host directives of a component, are applied up to `onInit`: their properties are set, `onInit` runs and their
 * `@HostAttribute` are written, and the content one assigns to `innerHTML` is written as the content of the element,
 * after the shadow root of a component. The ones of a component the server does not render are left to the browser. The
 * structural directives run, since they decide what is rendered, and the asynchronous ones are awaited. An expression
 * reading a global of the browser reads it through `globalThis`, `undefined` on the server.
 *
 * Comments mark the dynamic parts of the HTML for the browser: the interpolations, the blocks of `@if`, `@switch` and
 * `@for` with the items of the latter, and the elements structural directives are applied to. The inputs are written
 * into the `data-xd-inputs` attribute of the element, which the browser sets them from, since no template sets the inputs
 * of the root of a page, and the transfer state of `options` into a `<script type="application/json" data-xd-state>`
 * following it, which `getTransferState` reads. Both are written as JSON, which carries `undefined`, `NaN`, `±Infinity`,
 * a `bigint`, a `Date`, a `Map` and a `Set` too.
 *
 * A script following the element, the event contract, records the events of the user until the runtime of the browser is
 * there, which replays them once the components they happened on are hydrated (see `eventContract`).
 *
 * No `style` attribute is written, since a `Content-Security-Policy` without `'unsafe-inline'` blocks them: the inline
 * style of an element is moved into a rule of a `<style>`, the one the declarative shadow root holds after the stylesheet
 * of its component, or the one before the element for the attributes of the root, and the element holds the index of
 * its rule in its `data-xd-style` attribute. The browser moves the declarations back into the inline style of the
 * element when it hydrates it, through the CSSOM. The script and every `<style>` hold the nonce of `options`, if any.
 *
 * A component declaring `ssr: { render: false }` runs no code: only its empty element is written, with its inputs, and
 * the browser renders it. A customized built-in element is written with the tag it extends and its selector as `is`
 * (`<button is="copy-button">`), without a shadow root when it has no template.
 *
 * The server DOM must be installed, with `loadServerDom()` of `@xaendar/ssr/dom`, before the modules of `@xaendar/core`
 * and of the components are evaluated.
 *
 * The document of the page holds its request and its response (see `ServerPage`) under `Symbol.for('xaendar.page')`:
 * the URL and the base of `options`, the signal, then what the code of the page sets, read once the page is written. The
 * status is 200 unless the code sets one; in a bundle built for one locale (the `i18n` section of `xaendar.json`) the
 * `base` is the one the build is served from (`/it/`) unless `options` give another, and the `lang` and `dir` of the page are
 * the ones of the locale, which the code of the page may change. A bundle holding every locale renders each page in the
 * one `options` give, which `locale` of `@xaendar/i18n` then gives to all its code, `lang` and `dir` following it;
 * `@xaendar/router` sets it from the route of the URL (a redirection, a page not
 * found, an error page, the `status` of the route), with the title of the route, its head and its transfer state, which
 * joins the one of `options`.
 *
 * The `resource()`s of a component start before its `onInit`, and the component is written once their first loads
 * settled; the values of the ones holding a `key` are written after the transfer state of `options`, in a second
 * `<script type="application/json" data-xd-state>`, and the requests still running are aborted once the page is
 * written, or failed.
 *
 * With `@xaendar/di`, the page has a document of its own, whose root starts before the root component is rendered: its
 * initializers are called, the asynchronous ones awaited; each component then starts its injector before its `onInit`,
 * as a browser connecting it does. Once the page is written, or failed, what the providers of its components and of its
 * root created is disposed of (their `[Symbol.dispose]()`), since the server destroys no component.
 *
 * @example
 * ```ts
 * export function render(url: string): Promise<RenderedPage> {
 *   return renderPage(AppRoot, undefined, { url, signal: AbortSignal.timeout(10_000) });
 * }
 * ```
 *
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - The URL of the request and the base of the application, the transfer state of the page, the nonce of the `Content-Security-Policy` of the response, written
 *   on the script of the event contract and on the `<style>` elements, and the signal aborting the rendering.
 * @returns A promise resolving to the page: its HTML, its status, its redirection, its title, its language, its links and
 *   its metas.
 * @throws When the component is not defined, or has no template compiled for the server, when `inputs` leaves out a
 *   required input, passes an input declaring an alias by the name of its property or a name that is not an input of
 *   the component nor one its host directives expose, when an input or a value of the
 *   transfer state cannot be written into the HTML or is set both by `options` and by the code of the page, such as a function, when that transfer state uses the
 *   key `xaendar.resource`, when `options.locale` is not a language tag, when `options.nonce` is not a
 *   string, when an initializer of the root of the page
 *   throws or rejects, or when the code of the component throws while it is rendered. With the reason of
 *   `options.signal` once it aborts, before the page is written: what the page awaits is left behind, and the parts
 *   waiting for it render nothing once it settles, as the ones of a page that failed.
 */
export async function renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage> {
  return renderInPageLocale(component, inputs, options, false);
}

/**
 * Renders a component to HTML on the server, the page {@link renderPage} renders without its status, its headers (the
 * cookies an API sets while it renders), its redirection and its title: its element, with the attributes `@HostAttribute` writes on it, and its shadow root as a declarative
 * shadow root (`<template shadowrootmode="open">`), holding its stylesheet and its template, the components it renders
 * rendered the same way. A browser shows it before any script runs.
 *
 * @example
 * ```ts
 * const html = await renderToString(ProductPageComponent, { productId: '42' }, { state: { 'product:42': product } });
 * ```
 *
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - As {@link renderPage}.
 * @returns A promise resolving to the HTML of the component.
 * @throws As {@link renderPage}.
 */
export async function renderToString<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<string> {
  return (await renderPage(component, inputs, options)).html;
}
