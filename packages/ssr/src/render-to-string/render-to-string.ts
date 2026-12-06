import { entries, isNonEmpty, keys } from '@xaendar/common';
import { _assertRequiredInputs, _stringifyState, _toPropertyName, _TRANSFER_STATE_ATTRIBUTE, _updateInput, type CustomElement } from '@xaendar/core';
import { isVoidElement } from '@xaendar/internals';
import type { Constructor, Dictionary } from '@xaendar/types';
import type { RenderInputs } from '../types/render-inputs.type';
import type { RenderOptions } from '../types/render-options.type';
import type { ServerOutput } from '../types/server-output.type';
import type { ServerRuntime } from '../types/server-runtime.type';
import { abandonOutput } from '../utils/abandon-output/abandon-output.util';
import { _writeEventContract } from '../utils/event-contract/event-contract.util';
import { disposeInjectors, startInjector } from '../utils/injector-start/injector-start.util';
import { _getServerRender } from '../utils/server-render-registry/server-render-registry.util';
import { _createServerRuntime, _runOnServer } from '../utils/server-runtime/server-runtime.util';
import { writeStyleElement } from '../utils/server-styles/server-styles.util';
import { _getExtendedTagName, _isClientComponent, _renderComponent, _writeClientRoot } from '../utils/ssr-element/ssr-element.util';

/**
 * The escape of `<` in a string of JSON: a backslash, `u` and the code of the character, `003c`.
 */
const LESS_THAN_ESCAPE = `${String.fromCharCode(92)}u003c`;

/**
 * Renders a component to HTML on the server: its element, with the attributes `@HostAttribute` writes on it, and its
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
 * With `@xaendar/di`, the page has a document of its own, whose root starts before the root component is rendered: its
 * initializers are called, the asynchronous ones awaited; each component then starts its injector before its `onInit`,
 * as a browser connecting it does. Once the page is written, or failed, what the providers of its components and of its
 * root created is disposed of (their `[Symbol.dispose]()`), since the server destroys no component.
 *
 * @example
 * ```ts
 * const html = await renderToString(ProductPageComponent, { productId: '42' }, { state: { 'product:42': product } });
 * ```
 *
 * @param component - The class of the component, decorated with `@WebComponent`.
 * @param inputs - The inputs to set, by the name the templates bind them with: their alias, when they declare one.
 * @param options - The transfer state of the page, the nonce of the `Content-Security-Policy` of the response, written
 *   on the script of the event contract and on the `<style>` elements, and the signal aborting the rendering.
 * @returns A promise resolving to the HTML of the component.
 * @throws When the component is not defined, or has no template compiled for the server, when `inputs` leaves out a
 *   required input, passes an input declaring an alias by the name of its property or a name that is not an input of
 *   the component nor one its host directives expose, when an input or a value of the
 *   transfer state cannot be written into the HTML, such as a function, when an initializer of the root of the page
 *   throws or rejects, or when the code of the component throws while it is rendered. With the reason of
 *   `options.signal` once it aborts, before the page is written: what the page awaits is left behind.
 */
export async function renderToString<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<string> {
  const state = options?.state;
  const nonce = options?.nonce;
  const signal = options?.signal;
  // An aborted request runs no code of the components
  signal?.throwIfAborted();
  const runtime = _createServerRuntime(state, nonce);
  try {
    const page = renderPage(component, inputs, state, nonce, runtime, signal);
    return await (signal ? untilAborted(page, signal) : page);
  } finally {
    // The server destroys no component: what the providers of the page created is disposed of once it is written, or failed
    disposeInjectors(runtime.started, runtime.parent);
  }
}

/**
 * Renders a page (see {@link renderToString}) with its runtime.
 *
 * @param component - The class of the root component.
 * @param inputs - The inputs to set.
 * @param state - The transfer state of the page.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response.
 * @param runtime - The runtime of the page.
 * @param signal - The signal aborting the rendering.
 * @returns A promise resolving to the HTML of the page.
 * @throws As {@link renderToString}.
 */
async function renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs: RenderInputs<Component> | undefined, state: RenderOptions['state'], nonce: string | undefined, runtime: ServerRuntime, signal: AbortSignal | undefined): Promise<string> {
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
      const serializedState = state && isNonEmpty(state) ? _stringifyState(state, 'state') : undefined;
      if (clientOnly) {
        _writeClientRoot(out, tagName, is, component, serializedInputs);
      } else {
        _renderComponent<Component>(out, tagName, is, component, definition, element => {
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
      }

      // A void element, such as the `input` a customized built-in element extends, has no end tag
      if (!isVoidElement(tagName)) {
        out.push(`</${tagName}>`);
      }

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

  // Written once the page is rendered, when the events of the components of its asynchronous parts are known too
  return `${writeStyleElement(runtime.styles, nonce, true)}${html}${_writeEventContract(runtime.events, nonce)}${stateScript}`;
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
