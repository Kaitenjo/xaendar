import { membersOf } from '@xaendar/internals/dom';
import { installPlacedNodes } from '../context/context.util';
import { discard } from '../discard/discard.util';

/**
 * The nodes a template renders that a directive moved elsewhere, by the node standing for them there (see
 * {@link _placeNode}): clearing the scope they are at the top of handles that node as it handles the ones in place.
 *
 * N.B. Deliberate, to save time: read only for a node at the top of a cleared scope that is no longer in its parent,
 * which nothing else reads. Do not read it for every node.
 */
const placedNodes = new WeakMap<Element, Element>();

/**
 * Records that a node a template renders stands elsewhere in the DOM, at a node holding it, as `@@portal` of
 * `@xaendar/directives` moves an element: clearing the scope the node is at the top of handles the node standing for
 * it as the ones in place, removing it, or keeping it while the node leaves (see `onLeave`). The scope takes charge of
 * it then, which {@link _releasePlacedNode} tells.
 *
 * @param node - The node, rendered by a template.
 * @param placed - The node standing for it where it is.
 */
export function _placeNode(node: Element, placed: Element): void {
  installPlacedNodes(takePlacedNode);
  placedNodes.set(node, placed);
}

/**
 * Forgets a node placed elsewhere (see {@link _placeNode}), telling whether the directive placing it still handles it:
 * not when clearing the scope it is at the top of took charge of the node standing for it, which it removes.
 *
 * @param node - The node.
 * @returns `true` when the node was still placed: the directive puts it back, or removes what stands for it.
 */
export function _releasePlacedNode(node: Element): boolean {
  return placedNodes.delete(node);
}

/**
 * Takes the node standing for a node at the top of a cleared scope that a directive placed elsewhere (see
 * {@link _placeNode}): the scope takes charge of it from then on, and removes it. One out of the document, taken out by
 * its directive as the component of the template was suspended, or with the target holding it, goes here with the
 * components it holds: suspended, its removal would not destroy them.
 *
 * @param node - The node at the top of the scope, no longer in its parent.
 * @returns The node standing for it, `null` when there is none in the document.
 */
function takePlacedNode(node: Element): Element | null {
  const placed = placedNodes.get(node);
  if (!placed) {
    return null;
  }

  placedNodes.delete(node);
  if (membersOf(placed).isConnected) {
    return placed;
  }

  membersOf(placed).remove();
  discard(placed);
  return null;
}
