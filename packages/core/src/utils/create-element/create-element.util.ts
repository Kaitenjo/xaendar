import { MATHML_NS, SVG_NS } from '../../costants';
import type { RenderElementNamespace } from '../../types/render-element-namespace.type';
import { isInTryScope } from '../try-scope/try-scope.util';

/**
 * Tells that {@link constructorError} holds no error, since a constructor may throw `undefined`.
 */
const NO_ERROR = Symbol('no error');

/**
 * The error the constructor of a component of a scope threw while `createElement` created its element in the content
 * of a `@try`, which the browser reports on `window` instead of throwing it (see {@link createScopedInTry}): `NO_ERROR`
 * while there is none.
 */
let constructorError: unknown = NO_ERROR;

/**
 * Creates an element of a template in its namespace, as the compiler writes it in the constant of the element (see
 * `RenderElement`): an HTML element, the one without namespace, through {@link _createElement}, so that a component
 * defined is constructed by its class in the content of a `@try`.
 *
 * N.B. Deliberate, to save memory: the namespace comes from the constant of the element, shared by every instance and
 * left out for an HTML element, instead of a factory held by every context and changed by the code of the children of
 * an `<svg>`, a `<math>` or a `<foreignObject>`, which would need a context of their own for it. Do not go back to a
 * factory per context.
 *
 * @param tagName - The tag name of the element.
 * @param namespace - The namespace of the element, `undefined` for HTML.
 * @param is - The selector of the customized built-in element the element is, `undefined` for any other element.
 * @param registry - The registry of the scope the element is created in (see `_elementScope`), `undefined` for the
 *   global one: an SVG or a MathML element never has one.
 * @returns The element.
 * @throws The error of the constructor of a custom element, in the content of a `@try`.
 */
export function createNamespacedElement(tagName: string, namespace: RenderElementNamespace | undefined, is?: string, registry?: CustomElementRegistry): Element {
  switch (namespace) {
    case 1:
      return _createSVGElement(tagName);

    case 2:
      return _createMATHMLElement(tagName);

    default:
      return _createElement(tagName, is, registry);
  }
}

/**
 * Creates an HTML element with the specified tag name. In the content of a `@try`, the element of a custom element
 * already defined is constructed by its class, so that the error of the constructor is thrown here, as the template
 * calls it: `document.createElement` reports it and creates an element that is not the component.
 *
 * A customized built-in element is created with its selector as `is`, which decides its class only at the creation,
 * and gets the `is` attribute too, which `document.createElement` does not write: the element is the one the HTML of the
 * server holds, and selectors such as the one of `@Query` (`button[is="copy-button"]`) find it.
 *
 * An element of a scope is created by the registry of the scope, which decides its class (see `createScope`).
 *
 * @param tagName - The HTML tag name of the element to create.
 * @param is - The selector of the customized built-in element the element is, `undefined` for any other element.
 * @param registry - The registry of the scope the element is created in, `undefined` for the global one. A customized
 *   built-in element is never in a scope.
 * @returns The newly created HTML element.
 * @throws The error of the constructor of the custom element, in the content of a `@try`.
 */
export function _createElement(tagName: string, is?: string, registry?: CustomElementRegistry): HTMLElement {
  if (registry) {
    return isInTryScope() && registry.get(tagName) ? createScopedInTry(tagName, registry) : document.createElement(tagName, { customElementRegistry: registry });
  }

  const Component = isInTryScope() ? customElements.get(is ?? tagName) : undefined;
  if (is === undefined) {
    return Component ? new Component() : document.createElement(tagName);
  }

  const element = Component ? new Component() : document.createElement(tagName, { is });
  element.setAttribute('is', is);
  return element;
}

/**
 * Creates the element of a component of a scope in the content of a `@try`, throwing the error of its constructor:
 * `new` throws `Illegal constructor` for a class defined only in a scope, since the constructor of `HTMLElement` reads
 * the global registry, while `createElement` reports the error on `window`, synchronously, and creates an element that
 * is not the component. The error is taken from the event, which is prevented, and thrown.
 *
 * @param tagName - The tag name of the component in the scope.
 * @param registry - The registry of the scope.
 * @returns The element.
 * @throws The error of the constructor of the component.
 */
function createScopedInTry(tagName: string, registry: CustomElementRegistry): HTMLElement {
  constructorError = NO_ERROR;
  window.addEventListener('error', takeConstructorError);
  let element: HTMLElement;
  try {
    element = document.createElement(tagName, { customElementRegistry: registry });
  } finally {
    window.removeEventListener('error', takeConstructorError);
  }

  const error = constructorError;
  constructorError = NO_ERROR;
  if (error !== NO_ERROR) {
    throw error;
  }

  return element;
}

/**
 * Takes the error a constructor threw while {@link createScopedInTry} created its element, preventing the report of the
 * browser: the `@try` handles it.
 *
 * @param event - The error event of `window`.
 */
function takeConstructorError(event: ErrorEvent): void {
  constructorError = event.error;
  event.preventDefault();
}

/**
 * Creates an SVG element with the specified tag name using the SVG namespace.
 *
 * @param tagName - The SVG tag name of the element to create.
 * @returns The newly created SVG element.
 */
export function _createSVGElement(tagName: string): SVGElement {
  return document.createElementNS(SVG_NS, tagName);
}

/**
 * Creates a MathML element with the specified tag name using the MathML namespace.
 *
 * @param tagName - The MathML tag name of the element to create.
 * @returns The newly created MathML element.
 */
export function _createMATHMLElement(tagName: string): MathMLElement {
  return document.createElementNS(MATHML_NS, tagName);
}
