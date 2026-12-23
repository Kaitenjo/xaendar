import { entries, getTextDirection, isNonEmpty, keys, type RenderedPage } from '@xaendar/common';
import { _assertRequiredInputs, _RESOURCE_STATE_KEY, _stringifyState, _toPropertyName, _TRANSFER_STATE_ATTRIBUTE, _transferResource, _updateInput, type _ResourceEntry, type _ServerResource, type CustomElement } from '@xaendar/core';
import type { Constructor, Dictionary } from '@xaendar/types';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import type { ServerOutput } from '../types/server-output.type';
import type { ServerPage } from '../types/server-page.type';
import type { ServerRuntime } from '../types/server-runtime.type';
import { readBuildLocale } from '../utils/build-locale/build-locale.util';
import { abandonOutput } from '../utils/abandon-output/abandon-output.util';
import { _writeEventContract } from '../utils/event-contract/event-contract.util';
import { disposeInjectors, startInjector } from '../utils/injector-start/injector-start.util';
import { runInLocale, toPageLocale } from '../utils/page-locale/page-locale.util';
import { _getServerRender } from '../utils/server-render-registry/server-render-registry.util';
import { _createServerRuntime, _runOnServer } from '../utils/server-runtime/server-runtime.util';
import { writeStyleElement } from '../utils/server-styles/server-styles.util';
import { _getExtendedTagName, _isClientComponent, _writeComponentElement } from '../utils/ssr-element/ssr-element.util';

/**
 * The escape of `<` in a string of JSON: a backslash, `u` and the code of the character, `003c`.
 */
const LESS_THAN_ESCAPE = `${String.fromCharCode(92)}u003c`;

/**
 * What a key of the transfer state of the resources left out stands for among the JSON of their values (see
 * `writeResourceState`): never the JSON of a value.
 */
const LEFT_OUT = '';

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
 * rendered, its events are not listened to and the custom directives of its components are not applied: the browser
 * does it all. The custom directives of a native element are applied up to `onInit`: their properties are set,
 * `onInit` runs and their `@HostAttribute` are written, and the content one assigns to `innerHTML` is written as the
 * content of the element. The structural directives run, since they decide what is rendered, and the asynchronous ones
 * are awaited. An expression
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
 *   key `xaendar.resource`, when `options.locale` is not a language tag, when an initializer of the root of the page
 *   throws or rejects, or when the code of the component throws while it is rendered. With the reason of
 *   `options.signal` once it aborts, before the page is written: what the page awaits is left behind, and the parts
 *   waiting for it render nothing once it settles, as the ones of a page that failed.
 */
export async function renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage> {
  const locale = options?.locale;
  if (locale === undefined) {
    return renderRequest(component, inputs, options);
  }

  const tag = toPageLocale(locale);
  return runInLocale(tag, () => renderRequest(component, inputs, options, tag));
}

/**
 * Renders a page (see {@link renderPage}), in its locale when it has one.
 *
 * @param component - The class of the component.
 * @param inputs - The inputs to set.
 * @param options - The options of the page.
 * @param locale - The locale of the page in its canonical form, if any.
 * @returns A promise resolving to the page.
 * @throws As {@link renderPage}.
 */
async function renderRequest<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions, locale?: string): Promise<RenderedPage> {
  const state = options?.state;
  const nonce = options?.nonce;
  const signal = options?.signal;
  // An aborted request runs no code of the components
  signal?.throwIfAborted();
  // A bundle built for one locale (the `i18n` of `xaendar.json`) is served from its base and writes its language and direction
  const built = readBuildLocale();
  const page: ServerPage = { url: options?.url, base: options?.base ?? built?.base ?? '/', signal, request: options?.request, state: {}, lang: locale ?? built?.locale, dir: locale === undefined ? built?.dir : getTextDirection(locale) };
  const runtime = _createServerRuntime(state, nonce, page);
  runtime.locale = locale;
  try {
    const written = writePage(component, inputs, state, nonce, runtime, page, signal);
    const html = await (signal ? untilAborted(written, signal) : written);
    return { html, status: page.status ?? 200, location: page.location, headers: page.headers, title: page.title, lang: page.lang, dir: page.dir, links: page.links, meta: page.meta, jsonLd: page.jsonLd };
  } finally {
    // The parts still waiting (the page failed, or its signal aborted) render nothing from now on: nothing would dispose of what they create
    runtime.ended = true;
    // What the resources still load would never be written
    const { resources } = runtime;
    for (let i = 0; i < resources.length; i++) {
      resources[i].dispose();
    }

    // The server destroys no component: what the providers of the page created is disposed of once it is written, or failed
    disposeInjectors(runtime.started, runtime.parent);
  }
}

/**
 * Renders a component to HTML on the server, the page {@link renderPage} renders without its status, its redirection
 * and its title: its element, with the attributes `@HostAttribute` writes on it, and its shadow root as a declarative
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

/**
 * Writes a page (see {@link renderPage}) with its runtime.
 *
 * @param component - The class of the root component.
 * @param inputs - The inputs to set.
 * @param state - The transfer state of the page.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response.
 * @param runtime - The runtime of the page.
 * @param page - The request and the response of the page, whose transfer state, set while the root starts and the page
 *   renders, joins `state`.
 * @param signal - The signal aborting the rendering.
 * @returns A promise resolving to the HTML of the page.
 * @throws As {@link renderPage}.
 */
async function writePage<Component extends CustomElement>(component: Constructor<Component>, inputs: RenderInputs<Component> | undefined, state: RenderOptions['state'], nonce: string | undefined, runtime: ServerRuntime, page: ServerPage, signal: AbortSignal | undefined): Promise<string> {
  const out: ServerOutput = [];
  // The root of the document of the page starts first, its asynchronous initializers awaited
  // Each initializer runs in the runtime of the page, also the ones after an asynchronous one
  await _runOnServer(runtime, () => startInjector(runtime.parent, fn => _runOnServer(runtime, fn)));
  // Aborted while the root started: the page is no longer awaited, its components need not run
  signal?.throwIfAborted();
  let stateScript = '';
  try {
    _runOnServer(runtime, () => {
      const selector = customElements.getName(component);
      if (!selector) {
        throw new Error(`${component.name} is not defined: decorate it with @WebComponent, and install the server DOM with loadServerDom() before importing its module`);
      }

      // A customized built-in element has the tag it extends, and its selector as `is`: only it may have no template
      const extended = _getExtendedTagName(component);
      const tagName = extended ?? selector;
      const is = extended === undefined ? undefined : selector;
      const definition = _getServerRender(component);
      const clientOnly = _isClientComponent(component);
      if (!definition && !clientOnly && is === undefined) {
        throw new Error(`${component.name} has no template compiled for the server: build its module with the Vite plugin of @xaendar/build-tools in the server environment`);
      }

      // Bound by their aliases, set and written into `data-xd-inputs` by the names of their properties
      const properties = inputs && toProperties(component, inputs);
      _assertRequiredInputs(component, properties ? new Set(keys(properties)) : undefined, 'the inputs of renderToString');
      // Serialized first: a value the HTML cannot carry fails before any code of the component runs
      const serializedInputs = properties && isNonEmpty(properties) ? _stringifyState(properties, 'inputs') : undefined;
      const transferred = joinState(state, page.state);
      const serializedState = transferred && isNonEmpty(transferred) ? _stringifyState(transferred, 'state') : undefined;
      _writeComponentElement<Component>(out, tagName, is, component, definition, clientOnly, serializedInputs, element => {
        if (properties) {
          const _entries = entries(properties);
          for (let i = 0; i < _entries.length; i++) {
            const [name, value] = _entries[i];
            // As the templates and createComponent set an input, rejecting a name that is not one
            _updateInput(element, name, value);
          }
        }

        return serializedInputs;
      });

      if (serializedState) {
        // `<` written as an escape of JSON, so that the state cannot end the script early
        stateScript = `<script type="application/json" ${_TRANSFER_STATE_ATTRIBUTE}>${serializedState.replace(/</g, LESS_THAN_ESCAPE)}</script>`;
      }
    });
  } catch (error) {
    // The parts rendered later the root started run all the same: their failure tells nothing more of the page
    abandonOutput(out);
    throw error;
  }

  const html = await flatten(out);

  // Written once the page is rendered, when the events of the components of its asynchronous parts are known too, and
  // the values of the resources its components waited for
  return `${writeStyleElement(runtime.styles, nonce, true)}${html}${_writeEventContract(runtime.events, nonce)}${stateScript}${writeResourceState(runtime.transferable, state, page.state)}`;
}

/**
 * Writes the values of the resources of a page holding a `key` into a transfer state of their own, under
 * `_RESOURCE_STATE_KEY`, once the page is rendered: the components waited for them, so these are the values the HTML
 * shows, and each component hydrating with a resource giving a key starts it from its value without calling its loader.
 * A key is transferred only when every resource giving it gives the same value: one given with other values, or with a
 * value the HTML cannot carry (an instance of a class, a function, an error whose text throws), is left out with a
 * warning, never failing the page, and every resource giving it loads again in the browser. A resource whose key
 * function throws is left out likewise. The key is reserved on every page, whether a resource gives a value or not: the
 * browser reads it.
 *
 * @param resources - The resources of the page its components were written with (see `ServerRuntime.transferable`).
 * @param state - The transfer state of the options of the page.
 * @param added - The transfer state the code of the page set.
 * @returns The `<script type="application/json">` of the values, empty when none is transferred.
 * @throws When the transfer state of the options or of the code of the page already holds `_RESOURCE_STATE_KEY`.
 */
function writeResourceState(resources: readonly _ServerResource[], state: RenderOptions['state'], added: Readonly<Record<string, unknown>>): string {
  if (state && Object.hasOwn(state, _RESOURCE_STATE_KEY) || Object.hasOwn(added, _RESOURCE_STATE_KEY)) {
    throw new Error(`The key ${_RESOURCE_STATE_KEY} of the transfer state holds the values of the resources: give the value another key`);
  }

  let transferred: Dictionary<string, _ResourceEntry> | undefined;
  // The JSON of the value of each key met, `LEFT_OUT` for a key left out
  let written: Map<string, string> | undefined;
  let count = 0;
  for (let i = 0; i < resources.length; i++) {
    let key: string | undefined;
    let value: _ResourceEntry;
    let json: string;
    try {
      const served = _transferResource(resources[i]);
      if (!served) {
        continue;
      }

      // The key first: an error whose text throws leaves it out
      key = served[0];
      value = served.length > 2 ? [served[1], textOf(served[2])] : [served[1]];
      // The value read alone, so that a message names the resource rather than its entry, then the text of its error
      json = _stringifyState(value[0], `the resource ${key}`) + (value.length > 1 ? JSON.stringify(value[1]) : '');
    } catch (error) {
      console.warn(`Xaendar: the value of ${key === undefined ? 'a resource' : `the resource ${key}`} is not transferred, the browser loads it again: ${textOf(error)}`);
      // The other resources giving the key load again too: their components may hold the value not transferred
      if (key !== undefined) {
        count -= leaveOut(transferred, written ??= new Map(), key);
      }

      continue;
    }

    written ??= new Map();
    const previous = written.get(key);
    if (previous === undefined) {
      written.set(key, json);
      // Without prototype: a key from the URL (`__proto__`) is an entry like any other
      (transferred ??= Object.create(null) as Dictionary<string, _ResourceEntry>)[key] = value;
      count++;
    } else if (previous !== json && previous !== LEFT_OUT) {
      console.warn(`Xaendar: two resources of the page give the key ${key} with other values: it is not transferred, the browser loads again every resource giving it. Give each data a key of its own`);
      count -= leaveOut(transferred, written, key);
    }
  }

  if (!count) {
    return '';
  }

  // `<` written as an escape of JSON, so that the state cannot end the script early
  return `<script type="application/json" ${_TRANSFER_STATE_ATTRIBUTE}>${_stringifyState({ [_RESOURCE_STATE_KEY]: transferred }, 'state').replace(/</g, LESS_THAN_ESCAPE)}</script>`;
}

/**
 * Gives the text of an error: its message, or the error converted to a string when it is no `Error`.
 *
 * @param error - The error.
 * @returns The text.
 * @throws What the conversion of an error that is no `Error` throws (an object without prototype).
 */
function textOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Leaves a key out of the transfer state of the resources (see {@link writeResourceState}).
 *
 * @param transferred - The entries transferred so far, if any.
 * @param written - The JSON of the value of each key met.
 * @param key - The key.
 * @returns `1` when the key held an entry, removed, `0` otherwise.
 */
function leaveOut(transferred: Dictionary<string, _ResourceEntry> | undefined, written: Map<string, string>, key: string): number {
  const previous = written.get(key);
  written.set(key, LEFT_OUT);
  if (previous === undefined || previous === LEFT_OUT) {
    return 0;
  }

  delete transferred![key];
  return 1;
}

/**
 * Waits for the page, or rejects with the reason of the signal once it aborts, so that a part never settling (a request
 * without a timeout) does not hold the response, nor the page in memory, for good. The page rejecting later is handled:
 * it cannot end Node (`unhandledRejection`).
 *
 * @param page - The promise of the page.
 * @param signal - The signal aborting the rendering.
 * @returns A promise settling as the page, or rejected with the reason of the signal once it aborts.
 */
function untilAborted(page: Promise<string>, signal: AbortSignal): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) {
      // Aborted by an initializer of the root, in the synchronous part of the rendering
      abort();
    } else {
      signal.addEventListener('abort', abort, { once: true });
    }

    page.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/**
 * Joins the transfer state of the options of a page and the one its code set.
 *
 * @param state - The transfer state of the options, if any.
 * @param added - The transfer state the code of the page set.
 * @returns The transfer state of the page, `state` itself when the code set none.
 * @throws When a key is set by both.
 */
function joinState(state: RenderOptions['state'], added: Readonly<Record<string, unknown>>): RenderOptions['state'] {
  const _keys = keys(added);
  if (!_keys.length) {
    return state;
  }

  for (let i = 0; i < _keys.length; i++) {
    if (state && Object.hasOwn(state, _keys[i])) {
      throw new Error(`The key ${_keys[i]} of the transfer state is set by both the options of the page and its code: give it another key`);
    }
  }

  return { ...state, ...added };
}

/**
 * Translates the inputs of a component, by the names they are bound with, into the same inputs by the names of their
 * properties.
 *
 * @param component - The class of the component.
 * @param inputs - The inputs, by the names they are bound with: their aliases, when they declare one.
 * @returns The inputs, by the names of their properties.
 * @throws When an input is passed by the name of its property while it declares an alias.
 */
function toProperties(component: Constructor<CustomElement>, inputs: object): Dictionary<string, unknown> {
  const properties: Dictionary<string, unknown> = {};
  const _entries = entries(inputs);
  for (let i = 0; i < _entries.length; i++) {
    const [name, value] = _entries[i];
    properties[_toPropertyName(component, name)] = value;
  }

  return properties;
}

/**
 * Joins the output of the rendering into its HTML, waiting for the parts rendered later, all at once: a part waited
 * for after another would have no handler while the other is pending, and its rejection would end Node
 * (`unhandledRejection`) rather than the page.
 *
 * @param out - The output.
 * @returns A promise resolving to the HTML, rejected as soon as a part is.
 */
async function flatten(out: ServerOutput): Promise<string> {
  const parts = new Array<string | Promise<string>>(out.length);
  for (let i = 0; i < out.length; i++) {
    const part = out[i];
    parts[i] = typeof part === 'string' ? part : part.then(flatten);
  }

  return (await Promise.all(parts)).join('');
}
