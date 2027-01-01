import { _keepFailedPageCookies, entries, getTextDirection, isNonEmpty, isRedirectPage, keys, type RenderedPage } from '@xaendar/common';
import { _assertRequiredInputs, _RESOURCE_STATE_KEY, _stringifyState, _toPropertyName, _updateInput, type CustomElement } from '@xaendar/core';
import type { Constructor, Dictionary, NoArgsVoidFunction } from '@xaendar/types';
import type { RenderInputs } from '../../types/render-inputs.type';
import type { RenderOptions } from '../../types/render-options.type';
import type { ServerOutput } from '../../types/server-output.type';
import type { ServerPage } from '../../types/server-page.type';
import type { ServerRuntime } from '../../types/server-runtime.type';
import type { WrittenPage } from '../../types/written-page.type';
import { abandonOutput } from '../abandon-output/abandon-output.util';
import { readBuildLocale } from '../build-locale/build-locale.util';
import { _writeEventContract } from '../event-contract/event-contract.util';
import { flatten } from '../flatten/flatten.util';
import { disposeInjectors, startInjector } from '../injector-start/injector-start.util';
import { addModulePreloads } from '../module-preloads/module-preloads.util';
import { runInPage } from '../page-context/page-context.util';
import { toPageLocale } from '../page-locale/page-locale.util';
import { streamParts } from '../page-stream/page-stream.util';
import { writeResourceState, writeStateScript } from '../resource-state/resource-state.util';
import { _getServerRender } from '../server-render-registry/server-render-registry.util';
import { _createServerRuntime, _runOnServer } from '../server-runtime/server-runtime.util';
import { writeStyleElement } from '../server-styles/server-styles.util';
import { _getExtendedTagName, _isClientComponent, _writeComponentElement } from '../ssr-element/ssr-element.util';

/**
 * Renders a page (see `renderPage` and `renderToStream`), in its locale when its options give one.
 *
 * @param component - The class of the component.
 * @param inputs - The inputs to set.
 * @param options - The options of the page.
 * @param streamed - Whether the resources declaring `stream` are not waited for, their `@await` following the page.
 * @param created - Receives the element of the component once it is created, before its injector starts: what a fixture
 *   of the tests gives its providers through.
 * @returns A promise resolving to the page.
 * @throws As `renderPage`.
 */
export async function renderInPageLocale<Component extends CustomElement>(component: Constructor<Component>, inputs: RenderInputs<Component> | undefined, options: RenderOptions | undefined, streamed: boolean, created?: (element: object) => void): Promise<RenderedPage> {
  const locale = options?.locale === undefined ? undefined : toPageLocale(options.locale);
  const state = options?.state;
  const nonce = options?.nonce;
  // Not checked by the types where the entry is called by a server: render(url, request) of an entry reading a nonce there
  if (typeof (nonce ?? '') !== 'string') {
    throw new TypeError(`The nonce of the page must be a string, not ${Object.prototype.toString.call(nonce)}: create it in render(url, request), whose second argument is the request of the page, and return the page with its Content-Security-Policy`);
  }

  // The visitor leaving aborts the page too, when the server tells it (the signal toPageRequest gives the request)
  const left = options?.request?.signal;
  const signal = left && options.signal ? AbortSignal.any([options.signal, left]) : options?.signal ?? left;
  // An aborted request runs no code of the components
  signal?.throwIfAborted();
  // A bundle built for one locale (the `i18n` of `xaendar.json`) is served from its base and writes its language and direction
  const built = readBuildLocale();
  const page: ServerPage = { url: options?.url, base: options?.base ?? built?.base ?? '/', signal, request: options?.request, state: {}, lang: locale ?? built?.locale, dir: locale === undefined ? built?.dir : getTextDirection(locale) };
  const runtime = _createServerRuntime(state, nonce, page);
  runtime.context.locale = locale;
  runtime.created = created;
  if (streamed) {
    runtime.stream = { resources: new Map(), announced: [], parts: new Map(), count: 0 };
  }

  return runInPage(runtime.context, () => renderRequest(component, inputs, state, nonce, runtime, page, signal));
}

/**
 * Renders a page (see {@link renderInPageLocale}) with its runtime, and ends it. The cookies one failing had set are kept on
 * its request, for the page of the failure.
 *
 * @param component - The class of the component.
 * @param inputs - The inputs to set.
 * @param state - The transfer state of the page.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response.
 * @param runtime - The runtime of the page.
 * @param page - The request and the response of the page.
 * @param signal - The signal aborting the rendering.
 * @returns A promise resolving to the page.
 * @throws As `renderPage`.
 */
async function renderRequest<Component extends CustomElement>(component: Constructor<Component>, inputs: RenderInputs<Component> | undefined, state: RenderOptions['state'], nonce: string | undefined, runtime: ServerRuntime, page: ServerPage, signal: AbortSignal | undefined): Promise<RenderedPage> {
  let stream: ReadableStream<string> | undefined;
  const finish = () => finishPage(runtime);
  try {
    const written = writePage(component, inputs, state, nonce, runtime, page, signal, finish);
    const result = await (signal ? untilAborted(written, signal) : written);
    ({ stream } = result);
    page.beforeSend?.();
    page.sent = true;
    return { html: result.html, status: page.status ?? 200, location: page.location, headers: page.headers, title: page.title, lang: page.lang, dir: page.dir, links: addModulePreloads(page.links, runtime.modules), meta: page.meta, jsonLd: page.jsonLd, ...stream && { stream } };
  } catch (error) {
    // Who answers the failure sends them (see `createRequestHandler` of `@xaendar/common/node`)
    page.request && _keepFailedPageCookies(page.request, page.headers);
    throw error;
  } finally {
    // Else once its last part is sent
    stream || finish();
  }
}

/**
 * Ends a page written, failed or aborted, once: its parts still waiting render nothing from now on, since nothing would
 * dispose of what they create, its resources still loading, whose values would never be written, are aborted, the
 * elements its code waits for are no longer waited for, and what its providers created is disposed of.
 *
 * @param runtime - The runtime of the page.
 */
function finishPage(runtime: ServerRuntime): void {
  if (runtime.ended) {
    return;
  }

  runtime.ended = true;
  const { resources, context } = runtime;
  for (let i = 0; i < resources.length; i++) {
    resources[i].dispose();
  }

  context.definitionWaits?.forEach(forget => forget());
  context.definitionWaits = undefined;

  // The server destroys no component: what the providers of the page created is disposed of once it is over
  disposeInjectors(runtime.started, runtime.parent);
}

/**
 * Writes a page (see `renderPage`) with its runtime.
 *
 * @param component - The class of the root component.
 * @param inputs - The inputs to set.
 * @param state - The transfer state of the page.
 * @param nonce - The nonce of the `Content-Security-Policy` of the response.
 * @param runtime - The runtime of the page.
 * @param page - The request and the response of the page, whose transfer state, set while the root starts and the page
 *   renders, joins `state`.
 * @param signal - The signal aborting the rendering.
 * @param finish - Ends the page, once its last part is sent for a page streaming some.
 * @returns A promise resolving to the HTML of the page, and the stream of its other parts, if any.
 * @throws As `renderPage`.
 */
async function writePage<Component extends CustomElement>(component: Constructor<Component>, inputs: RenderInputs<Component> | undefined, state: RenderOptions['state'], nonce: string | undefined, runtime: ServerRuntime, page: ServerPage, signal: AbortSignal | undefined, finish: NoArgsVoidFunction): Promise<WrittenPage> {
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
        runtime.created?.(element);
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
        stateScript = writeStateScript(serializedState);
      }
    });
  } catch (error) {
    // The parts rendered later the root started run all the same: their failure tells nothing more of the page
    abandonOutput(out);
    throw error;
  }

  const html = await flatten(out);

  // The browser reads the values of the resources there, whether the page has some or not
  if (state && Object.hasOwn(state, _RESOURCE_STATE_KEY) || Object.hasOwn(page.state, _RESOURCE_STATE_KEY)) {
    throw new Error(`The key ${_RESOURCE_STATE_KEY} of the transfer state holds the values of the resources: give the value another key`);
  }

  // Written once the page is rendered, when the events of the components of its asynchronous parts are known too, and
  // the values of the resources its components waited for
  const document = `${writeStyleElement(runtime.styles, nonce, true)}${html}${_writeEventContract(runtime.events, nonce)}${stateScript}`;
  const { stream } = runtime;
  if (!stream) {
    return { html: `${document}${writeResourceState(runtime.transferable, new Map(), false, [], [])}`, stream: undefined };
  }

  if (isRedirectPage(page)) {
    // Nobody reads its HTML
    return { html: document, stream: undefined };
  }

  const parts = streamParts(runtime, stream, document, signal, finish);
  return { html: `${document}${parts.state}`, stream: parts.stream };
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
function untilAborted(page: Promise<WrittenPage>, signal: AbortSignal): Promise<WrittenPage> {
  return new Promise<WrittenPage>((resolve, reject) => {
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
