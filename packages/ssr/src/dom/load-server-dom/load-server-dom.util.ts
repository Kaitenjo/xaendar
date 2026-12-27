import { _setReactivityHost, type _ReactivityHost } from '@xaendar/reactivity';
import { ServerCustomElementRegistry } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerHTMLElement } from '../server-html-element/server-html-element';

/**
 * Whether the application runs in development, written by the plugin of `@xaendar/build-tools`: `true` in its dev
 * server and in the tests, `false` in a build for production.
 */
declare const __XAENDAR_DEV__: boolean | undefined;

/**
 * The classes of the native HTML elements, which a customized built-in element extends through `customElementOf`
 * (`customElementOf(HTMLButtonElement)`) when its module is evaluated.
 */
const HTML_ELEMENT_CLASSES = ['HTMLAnchorElement', 'HTMLAreaElement', 'HTMLAudioElement', 'HTMLBRElement', 'HTMLBaseElement', 'HTMLBodyElement', 'HTMLButtonElement', 'HTMLCanvasElement', 'HTMLDListElement', 'HTMLDataElement', 'HTMLDataListElement', 'HTMLDetailsElement', 'HTMLDialogElement', 'HTMLDivElement', 'HTMLEmbedElement', 'HTMLFieldSetElement', 'HTMLFormElement', 'HTMLHRElement', 'HTMLHeadElement', 'HTMLHeadingElement', 'HTMLHtmlElement', 'HTMLIFrameElement', 'HTMLImageElement', 'HTMLInputElement', 'HTMLLIElement', 'HTMLLabelElement', 'HTMLLegendElement', 'HTMLLinkElement', 'HTMLMapElement', 'HTMLMenuElement', 'HTMLMetaElement', 'HTMLMeterElement', 'HTMLModElement', 'HTMLOListElement', 'HTMLObjectElement', 'HTMLOptGroupElement', 'HTMLOptionElement', 'HTMLOutputElement', 'HTMLParagraphElement', 'HTMLPictureElement', 'HTMLPreElement', 'HTMLProgressElement', 'HTMLQuoteElement', 'HTMLScriptElement', 'HTMLSelectElement', 'HTMLSlotElement', 'HTMLSourceElement', 'HTMLSpanElement', 'HTMLStyleElement', 'HTMLTableCaptionElement', 'HTMLTableCellElement', 'HTMLTableColElement', 'HTMLTableElement', 'HTMLTableRowElement', 'HTMLTableSectionElement', 'HTMLTemplateElement', 'HTMLTextAreaElement', 'HTMLTimeElement', 'HTMLTitleElement', 'HTMLTrackElement', 'HTMLUListElement', 'HTMLVideoElement'];

/**
 * The key of the mark, on `globalThis`, the server rendering of the development server of `@xaendar/build-tools` sets
 * before loading the entry of the server.
 *
 * N.B. Deliberate: a key shared through the registry of the symbols. Do not import one package from the other.
 */
const DEV_SERVER = Symbol.for('xaendar.devServer');

/**
 * The key, on `globalThis`, of the `customElements` {@link loadServerDom} installed, which tells the server DOM of another
 * evaluation of this module from the DOM of a browser or of the tests.
 */
const SERVER_REGISTRY = Symbol.for('xaendar.serverRegistry');

/**
 * Tells whether another evaluation of this module installed the server DOM of the process: the one before Vite restarted,
 * or the one of another application, which holds its own copy of the package.
 *
 * @returns Whether the elements are the ones of its registry.
 */
function hasPreviousDom(): boolean {
  const { customElements } = globalThis;
  return !!customElements && customElements === Reflect.get(globalThis, SERVER_REGISTRY) && !(customElements instanceof ServerCustomElementRegistry);
}

/**
 * Removes the server DOM another evaluation of this module installed (see {@link hasPreviousDom}): Vite restarting
 * evaluates the whole application again in the same process, and the registry left would keep the elements defined before
 * (an element a package defines once, as `<xd-router-outlet>`, keeps the first class), which the new modules know nothing
 * of.
 */
function removePreviousDom(): void {
  const { HTMLElement } = globalThis;
  for (let i = 0; i < HTML_ELEMENT_CLASSES.length; i++) {
    if (Reflect.get(globalThis, HTML_ELEMENT_CLASSES[i]) === HTMLElement) {
      Reflect.deleteProperty(globalThis, HTML_ELEMENT_CLASSES[i]);
    }
  }

  Reflect.deleteProperty(globalThis, 'customElements');
  Reflect.deleteProperty(globalThis, 'CustomElementRegistry');
  Reflect.deleteProperty(globalThis, 'HTMLElement');
}

/**
 * The host of the signals outside of the render of a page: nothing reacts on a server, so no effect ever runs, nor a
 * resource, which is one.
 */
const IDLE_HOST: _ReactivityHost = { effect: () => () => undefined };

/**
 * Installs the server DOM: the globals `HTMLElement` and `customElements` the modules of the components need when they
 * are evaluated, since a component extends `HTMLElement` and `@WebComponent` defines it in `customElements`,
 * `CustomElementRegistry`, which the scopes construct (see `createScope`), and the
 * classes of the native HTML elements (`HTMLButtonElement`…), which a customized built-in element extends through
 * `customElementOf`: on the server they are all `HTMLElement`, whose `customElementOf` is `CustomElement`. A global
 * already there, such as the one of a browser or of a DOM emulated by the tests, is kept; on the dev server, the ones of
 * the server DOM installed before Vite restarted are replaced.
 *
 * An application built for production is refused in a process where another one, with its own copy of the packages,
 * installed the server DOM: they would share the elements and what the packages keep on `globalThis`, and the pages of
 * the second would get the services and the routes of the first. The dev server and the tests evaluate the packages of
 * the same application again, and go on.
 *
 * Without a `document`, neither of a browser nor of the tests, it also keeps `effect()`, `watch()` and `resource()` from
 * running, the ones of a module as it is imported included: a value loaded once would be the one of every visitor, and
 * an effect would run where the page it is written for does not exist. The render of a page puts its own runtime in
 * place while it runs the code of the components (see `_runOnServer`).
 *
 * It must run before the modules of `@xaendar/core` and of the components are evaluated: the entry of the server calls
 * it first, and imports them afterwards, as it does with `loadSignals()`.
 *
 * @example
 * ```ts
 * import { loadSignals } from '@xaendar/signals';
 * import { loadServerDom } from '@xaendar/ssr/dom';
 *
 * loadSignals();
 * loadServerDom();
 *
 * const { renderToString } = await import('@xaendar/ssr');
 * const { AppRootComponent } = await import('./app-root/app-root.xd.component');
 * ```
 *
 * @throws An `Error` when the process already renders another application.
 */
export function loadServerDom(): void {
  if (typeof document === 'undefined') {
    _setReactivityHost(IDLE_HOST);
  }

  if (hasPreviousDom()) {
    if (Reflect.get(globalThis, DEV_SERVER) === true) {
      removePreviousDom();
    } else if (typeof __XAENDAR_DEV__ === 'boolean' && !__XAENDAR_DEV__) {
      throw new Error('This process already renders another application built with @xaendar/ssr, whose elements, services and routes would mix with the ones of this one: run each application in a process, or in a worker thread, of its own');
    }
  }

  if (!globalThis.customElements) {
    globalThis.customElements = new ServerCustomElementRegistry() as unknown as CustomElementRegistry;
    Reflect.set(globalThis, SERVER_REGISTRY, globalThis.customElements);
  }

  globalThis.CustomElementRegistry ??= ServerCustomElementRegistry as unknown as typeof CustomElementRegistry;
  globalThis.HTMLElement ??= ServerHTMLElement as unknown as typeof HTMLElement;
  for (let i = 0; i < HTML_ELEMENT_CLASSES.length; i++) {
    if (Reflect.get(globalThis, HTML_ELEMENT_CLASSES[i]) === undefined) {
      Reflect.set(globalThis, HTML_ELEMENT_CLASSES[i], globalThis.HTMLElement);
    }
  }
}
