import { ServerCustomElementRegistry } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerHTMLElement } from '../server-html-element/server-html-element';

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
 * Removes the server DOM another evaluation of this module installed: Vite restarting evaluates the whole application
 * again in the same process, and the registry left would keep the elements defined before (an element a package defines
 * once, as `<xd-router-outlet>`, keeps the first class), which the new modules know nothing of.
 */
function removePreviousDom(): void {
  const { customElements } = globalThis;
  if (!customElements || customElements !== Reflect.get(globalThis, SERVER_REGISTRY) || customElements instanceof ServerCustomElementRegistry) {
    return;
  }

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
 * Installs the server DOM: the globals `HTMLElement` and `customElements` the modules of the components need when they
 * are evaluated, since a component extends `HTMLElement` and `@WebComponent` defines it in `customElements`,
 * `CustomElementRegistry`, which the scopes construct (see `createScope`), and the
 * classes of the native HTML elements (`HTMLButtonElement`…), which a customized built-in element extends through
 * `customElementOf`: on the server they are all `HTMLElement`, whose `customElementOf` is `CustomElement`. A global
 * already there, such as the one of a browser or of a DOM emulated by the tests, is kept; on the dev server, the ones of
 * the server DOM installed before Vite restarted are replaced.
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
 */
export function loadServerDom(): void {
  if (Reflect.get(globalThis, DEV_SERVER) === true) {
    removePreviousDom();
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
