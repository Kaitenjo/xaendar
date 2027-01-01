import type { Function } from '@xaendar/types';
import { extendedTagOf } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerElement } from '../server-element/server-element';
import { ServerElementInternals } from '../server-element-internals/server-element-internals';
import type { ServerShadowRoot } from '../types/server-shadow-root.type';

/**
 * The registry the next element constructed is created in (see {@link constructInRegistry}), `null` for the global one.
 */
let constructionRegistry: CustomElementRegistry | null = null;

/**
 * The `HTMLElement` of the server DOM, which the components extend: it can only be constructed as a custom element
 * defined in the registry, which gives it its tag name, as in a browser.
 */
export class ServerHTMLElement extends ServerElement {
  /**
   * The open shadow root attached to the element, `null` until it attaches one.
   */
  public shadowRoot: ServerShadowRoot | null = null;
  /**
   * The registry of the scope the element is created in (see `createScope`), left out for the global one: the
   * template of the component it is renders in the scope the tags the scope holds, as in a browser.
   */
  public customElementRegistry?: CustomElementRegistry;
  /**
   * The shadow root the element attached, a closed one included, which {@link shadowRoot} does not give. Named apart, as
   * the field below, from the fields the components declare.
   */
  private _xdAttachedRoot: ServerShadowRoot | null = null;
  /**
   * Whether the element attached its internals.
   */
  private _xdHasInternals = false;

  /**
   * Creates the element of a custom element, with the tag name the registry defines its class with: the global one, or
   * the one of a scope (see {@link constructInRegistry}). A customized built-in element has the tag it extends, as in a
   * browser, so the checks reading its tag see the native element it is.
   *
   * @throws A `TypeError` when the class is not defined in the registry.
   */
  constructor() {
    const registry = constructionRegistry;
    constructionRegistry = null;
    const localName = (registry ?? globalThis.customElements)?.getName(new.target as unknown as CustomElementConstructor);
    if (!localName) {
      throw new TypeError('Illegal constructor');
    }

    super();
    this.localName = extendedTagOf(new.target as unknown as CustomElementConstructor) ?? localName;
    if (registry) {
      this.customElementRegistry = registry;
    }
  }

  /**
   * Attaches a shadow root to the element.
   *
   * @param init - The options of the shadow root.
   * @returns The shadow root.
   * @throws A `NotSupportedError` when the element already attached one.
   */
  public attachShadow(init: ShadowRootInit): ServerShadowRoot {
    if (this._xdAttachedRoot) {
      throw new DOMException(`<${this.localName}> already has a shadow root`, 'NotSupportedError');
    }

    const root: ServerShadowRoot = {
      nodeType: 11,
      parentNode: null,
      host: this,
      mode: init.mode,
      delegatesFocus: !!init.delegatesFocus,
      slotAssignment: init.slotAssignment ?? 'named',
      serializable: !!init.serializable,
      clonable: !!init.clonable,
      adoptedStyleSheets: []
    };

    this._xdAttachedRoot = root;
    if (init.mode === 'open') {
      this.shadowRoot = root;
    }

    return root;
  }

  /**
   * Attaches its internals to the element, as in a browser: what the element writes in them is in no HTML (see
   * {@link ServerElementInternals}).
   *
   * @returns The internals.
   * @throws A `NotSupportedError` for a customized built-in element, a class whose `disabledFeatures` refuse the internals
   *   and an element that already attached them.
   */
  public attachInternals(): ElementInternals {
    const constructor = this.constructor as unknown as CustomElementConstructor & { disabledFeatures?: readonly string[] };
    if (extendedTagOf(constructor) !== undefined) {
      throw new DOMException(`attachInternals(): <${this.localName}> is a customized built-in element, which has no internals`, 'NotSupportedError');
    }

    if (constructor.disabledFeatures?.includes('internals')) {
      throw new DOMException(`attachInternals(): the disabledFeatures of <${this.localName}> refuse the internals`, 'NotSupportedError');
    }

    if (this._xdHasInternals) {
      throw new DOMException(`attachInternals(): <${this.localName}> already attached its internals`, 'NotSupportedError');
    }

    this._xdHasInternals = true;
    return new ServerElementInternals(this, () => this._xdAttachedRoot) as unknown as ElementInternals;
  }

  /**
   * Writes an attribute, calling `attributeChangedCallback` when the class observes it.
   *
   * @param name - The name of the attribute.
   * @param value - The value.
   * @throws A `DOMException` `InvalidCharacterError` for a name the browser rejects (see `ServerElement.setAttribute`).
   */
  public override setAttribute(name: string, value: string): void {
    const oldValue = this.getAttribute(name);
    super.setAttribute(name, value);
    this._attributeChanged(name, oldValue);
  }

  /**
   * Removes an attribute, calling `attributeChangedCallback` when the class observes it and the element had it: as in a
   * browser, removing an attribute the element does not have changes nothing.
   *
   * @param name - The name of the attribute.
   */
  public override removeAttribute(name: string): void {
    const oldValue = this.getAttribute(name);
    if (oldValue !== null) {
      super.removeAttribute(name);
      this._attributeChanged(name, oldValue);
    }
  }

  /**
   * Calls `attributeChangedCallback` of the element, when its class declares it and observes the attribute
   * (`observedAttributes`), as a browser does.
   *
   * @param name - The name of the attribute.
   * @param oldValue - The value of the attribute before the change.
   */
  private _attributeChanged(name: string, oldValue: string | null): void {
    const observed = (this.constructor as { observedAttributes?: readonly string[] }).observedAttributes;
    const callback = (this as { attributeChangedCallback?: Function<[name: string, oldValue: string | null, newValue: string | null], void> }).attributeChangedCallback;
    if (callback && observed?.includes(name)) {
      callback.call(this, name, oldValue, this.getAttribute(name));
    }
  }
}

/**
 * Constructs the element of a component defined in the registry of a scope, as `createElement` with its
 * `customElementRegistry` does in a browser: `new` alone reads the global registry, where the class of a scope may not
 * be defined.
 *
 * @param Component - The class of the component.
 * @param registry - The registry of the scope.
 * @returns The element.
 * @throws A `TypeError` when the class is not defined in the registry, and the error of the constructor.
 */
export function constructInRegistry<Component extends object>(Component: new () => Component, registry: CustomElementRegistry): Component {
  constructionRegistry = registry;
  try {
    return new Component();
  } finally {
    constructionRegistry = null;
  }
}
