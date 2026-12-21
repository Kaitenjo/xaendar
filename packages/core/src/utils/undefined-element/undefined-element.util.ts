/**
 * Tells whether an element is a custom element whose class is not defined yet in its registry: an autonomous one
 * (`<x-card>`), or a customized built-in one (`<button is="x-copy">`), whose tag is the native one and whose name is in
 * `is`. Once defined, it may become a component writing the same attributes, classes and styles as the template, which
 * the runtime merges by their levels.
 *
 * @param element - The element.
 * @returns `true` for a custom element not defined yet.
 */
export function isUndefinedCustomElement(element: Element): boolean {
  const name = element.localName.includes('-') ? element.localName : element.getAttribute('is');
  return name !== null && !(element.customElementRegistry ?? customElements).get(name);
}
