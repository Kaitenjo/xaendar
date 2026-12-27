import { MATHML_NS, SVG_NS } from '../../costants';
import type { RenderElementNamespace } from '../../types/render-element-namespace.type';
import { createElementInTry } from '../try-scope/try-scope.util';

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
  const constructed = createElementInTry(tagName, is, registry);
  if (registry) {
    return constructed ?? document.createElement(tagName, { customElementRegistry: registry });
  }

  if (is === undefined) {
    return constructed ?? document.createElement(tagName);
  }

  const element = constructed ?? document.createElement(tagName, { is });
  element.setAttribute('is', is);
  return element;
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
