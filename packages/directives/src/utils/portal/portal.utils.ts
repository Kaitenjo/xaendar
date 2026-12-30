import { _DEV_MODE, _moveNode, _placeNode, _releasePlacedNode, _removeNode } from '@xaendar/core';
import type { OpenPortal } from '../../types/open-portal.type';
import { lookUpFrom } from '../lookup-owner/lookup-owner.utils';

/**
 * The tag of the element holding the content a portal moves: a plain element, never defined, whose shadow root adopts
 * the stylesheets of the component the content comes from.
 */
export const PORTAL_TAG = 'xd-portal';

/**
 * The stylesheet every portal adopts first, created once: the holder generates no box, so the content lays out as if it
 * were a child of the target.
 *
 * N.B. Deliberate: one sheet shared by every portal, created on first use (the server and the tests may have no
 * `CSSStyleSheet` when the module is loaded), instead of one per portal. Do not create it per portal.
 */
let holderSheet: CSSStyleSheet | undefined;

/**
 * Moves an element into a target elsewhere in the DOM (see `@@portal`), inside a holder whose shadow root adopts the
 * stylesheets of the shadow root the element was rendered in: the rules of the component keep applying to it, as they
 * apply to nothing else of the target. The element keeps its bindings, its listeners and its effects, which refer to it
 * and not to its place, and the components it holds keep their state, and find the services of `@xaendar/di` from the
 * place the element is written in.
 *
 * A comment takes the place of the element, and the holder stands for it in the scope of its template (`_placeNode` of
 * core): clearing the scope removes the holder as it removes the nodes in place, once the element left (`onLeave`).
 *
 * @param element - The element, rendered by its template.
 * @param target - The element the holder is appended to.
 * @returns The holder, which the portal moves, and the comment in the place of the element.
 */
export function openPortal(element: Element, target: Element): OpenPortal {
  const holder = document.createElement(PORTAL_TAG);
  const root = holder.attachShadow({ mode: 'open' });
  const source = element.getRootNode();
  holderSheet ??= createHolderSheet();
  root.adoptedStyleSheets = source instanceof ShadowRoot ? [holderSheet].concat(source.adoptedStyleSheets) : [holderSheet];
  const placeholder = document.createComment('portal');
  element.parentNode?.insertBefore(placeholder, element);
  lookUpFrom(holder, placeholder);
  target.append(holder);
  move(root, element);
  _placeNode(element, holder);
  return { holder, placeholder };
}

/**
 * Closes a portal, as the directive is destroyed. When the scope of its template took charge of the holder (see
 * `openPortal`), as it removes the element, the holder is left to it: removed at once, or once the element left. Else
 * the template still renders the element (a conditional binding no longer applies the directive), or its nodes go with
 * a node removed already: the element goes back to its place, and the holder is removed.
 *
 * @param element - The element.
 * @param portal - The portal of the element.
 */
export function closePortal(element: Element, { holder, placeholder }: OpenPortal): void {
  if (_releasePlacedNode(element)) {
    const parent = placeholder.parentNode;
    if (parent) {
      move(parent, element, placeholder);
    }

    detach(holder);
  } else if (placeholder.parentNode) {
    // The content leaving, after its exit animation, goes on finding the services of the component
    lookUpFrom(holder, placeholder.parentNode);
  }

  detach(placeholder);
}

/**
 * Suspends a portal, as the component holding the element is removed with the DOM APIs: the holder leaves the target
 * the same way, suspending the components it holds, so that the element is not left shown, and the target does not
 * hold the component, if it is never inserted again.
 *
 * @param holder - The holder.
 */
export function suspendPortal(holder: HTMLElement): void {
  holder.remove();
}

/**
 * Resumes a portal, as the component holding the element is inserted again: the holder goes back to the end of the
 * target, resuming the components it holds.
 *
 * @param holder - The holder.
 * @param target - The target.
 */
export function resumePortal(holder: HTMLElement, target: Element): void {
  if (!holder.isConnected) {
    target.append(holder);
  }
}

/**
 * Moves the holder of a portal into another target, unless it is there already.
 *
 * @param holder - The holder.
 * @param target - The new target.
 */
export function movePortal(holder: HTMLElement, target: Element): void {
  if (holder.parentNode !== target) {
    move(target, holder);
  }
}

/**
 * Finds the element a portal moves its content into: the one given, the first one a selector matches in the document,
 * or the body of the document. No element (`null`, as a search of the document finding nothing gives) is no target, as
 * `undefined`: the content goes to the body, until the target is there.
 *
 * @param target - The element, a selector, or `undefined` or `null` for the body.
 * @returns The element.
 * @throws When the selector matches no element and, in development, for an element of another document, whose stylesheets
 *   cannot be the ones of the component.
 */
export function resolvePortalTarget(target: Element | string | null | undefined): Element {
  if (target === undefined || target === null) {
    return document.body;
  }

  if (typeof target !== 'string') {
    if (_DEV_MODE && target.ownerDocument !== document) {
      throw new Error(`The target <${target.localName}> of @@portal is in another document, as the one of an <iframe>: a portal moves its content only inside its own`);
    }

    return target;
  }

  const found = document.querySelector(target);
  if (!found) {
    throw new Error(`The target "${target}" of @@portal matches no element of the document`);
  }

  return found;
}

/**
 * Removes a node of the portal as the framework removes its nodes, destroying the components it holds instead of
 * suspending them (see `_removeNode`).
 *
 * @param node - The holder or the placeholder.
 */
function detach(node: Node): void {
  const parent = node.parentNode;
  if (parent) {
    _removeNode(parent, node);
  }
}

/**
 * Inserts a node into another one. Both in the document, the framework moves it (see `_moveNode` of core): the components
 * it holds stay as they are, instead of being suspended and resumed.
 *
 * @param parent - The new parent.
 * @param node - The node.
 * @param reference - The node it is inserted before, `null` to append it.
 */
function move(parent: ParentNode & Node, node: Node, reference: Node | null = null): void {
  node.isConnected && parent.isConnected ? _moveNode(parent, node, reference) : parent.insertBefore(node, reference);
}

/**
 * Creates the stylesheet of the holders (see {@link holderSheet}).
 *
 * @returns The stylesheet.
 */
function createHolderSheet(): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(':host { display: contents }');
  return sheet;
}
