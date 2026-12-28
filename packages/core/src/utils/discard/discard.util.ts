import { _DISCARD_KEY } from '../../costants';
import type { CustomElement } from '../../models/custom-element/custom-element';

/**
 * Destroys a component suspended out of the document, then the ones inside it, through the open shadow roots, in the
 * order the browser disconnects them: nothing disconnects them again. Does nothing for a component that is not suspended.
 *
 * @param component - The component.
 */
export function discard(component: CustomElement): void {
  if (component[_DISCARD_KEY]()) {
    discardInside(component);
    discardInside(component.shadowRoot);
  }
}

/**
 * Destroys the components suspended below a node (see {@link discard}).
 *
 * @param root - The node, `null` for an element without a shadow root.
 */
function discardInside(root: ParentNode | null): void {
  root?.querySelectorAll('*').forEach(element => {
    (element as Partial<CustomElement>)[_DISCARD_KEY]?.();
    discardInside(element.shadowRoot);
  });
}
