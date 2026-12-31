import { WRAPPED_ATTRIBUTE } from '@xaendar/internals';

/**
 * The code the wrappers of every framework share: what they tell an element of its life, which the framework knows and
 * the element does not.
 *
 * N.B. Deliberate: it reaches the element through its methods, without importing `@xaendar/core`, so that a server
 * loading a wrapper loads no component.
 */
export const LIFECYCLE_MODULE = `/**
 * Starts an element waiting for the inputs its framework writes once it is in the page. On a server it goes on waiting:
 * its HTML holds the attribute, for the element to wait in the browser too.
 */
export function start(element) {
  if (typeof customElements === 'undefined' || !element.hasAttribute('${WRAPPED_ATTRIBUTE}')) {
    return;
  }

  element.removeAttribute('${WRAPPED_ATTRIBUTE}');
  // Out of the page, or its class not loaded yet: the browser connects it then
  if (element.isConnected) {
    try {
      element.connectedCallback?.();
    } catch (error) {
      // As the browser does for an element it connects: the framework goes on with the rest of the page
      reportError(error);
    }
  }
}

/**
 * Destroys an element its framework removed for good, along with the components in its shadow root: a component taken
 * out of the page by other code only waits to be inserted again. One still in the page, during an exit animation, is
 * destroyed when it leaves it. The children of the tag are left to their own wrappers: the framework may show them again.
 */
export function discard(element) {
  element[Symbol.for('xaendar.discard')]?.();
  // The one of the browser: a form gives its fields named "shadowRoot" in its place
  Reflect.get(Element.prototype, 'shadowRoot', element)?.querySelectorAll('*').forEach(discard);
}
`;
