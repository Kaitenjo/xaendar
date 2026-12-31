import { membersOf } from '@xaendar/internals/dom';
import { _DISCARD_KEY } from '../../costants';
import type { CustomElement } from '../../models/custom-element/custom-element';

/**
 * Destroys the components of an element taken out of the document with the DOM APIs, which nothing disconnects again: the
 * element, when it is a component, then the ones inside it, through the open shadow roots, in the order the browser
 * disconnects them. The ones suspended are destroyed at once, the ones the browser has not told yet that they were
 * disconnected when it does (see `_DISCARD_KEY`).
 *
 * In the document, only the element is told, to be destroyed when it leaves: the ones inside it stay to who removes it.
 *
 * @param element - The element.
 */
export function discard(element: Element): void {
  (element as Partial<CustomElement>)[_DISCARD_KEY]?.();
  const members = membersOf(element);
  if (!members.isConnected) {
    discardInside(members);
    discardInside(members.shadowRoot);
  }
}

/**
 * Destroys the components below a node out of the document (see {@link discard}).
 *
 * @param root - The node, `null` for an element without a shadow root.
 */
function discardInside(root: ParentNode | null): void {
  root?.querySelectorAll('*').forEach(element => {
    (element as Partial<CustomElement>)[_DISCARD_KEY]?.();
    discardInside(membersOf(element).shadowRoot);
  });
}
