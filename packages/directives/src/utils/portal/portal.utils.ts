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
 * and not to its place; with `moveBefore`, the components it holds stay connected, keeping their state.
 *
 * @param element - The element, rendered by its template.
 * @param target - The element the holder is appended to.
 * @returns The holder, which the portal moves and removes.
 */
export function openPortal(element: Element, target: Element): HTMLElement {
  const holder = document.createElement(PORTAL_TAG);
  const root = holder.attachShadow({ mode: 'open' });
  const source = element.getRootNode();
  holderSheet ??= createHolderSheet();
  root.adoptedStyleSheets = source instanceof ShadowRoot ? [holderSheet].concat(source.adoptedStyleSheets) : [holderSheet];
  target.append(holder);
  move(root, element);
  return holder;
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
 * or the body of the document.
 *
 * @param target - The element, a selector, or `undefined` for the body.
 * @returns The element.
 * @throws When the selector matches no element.
 */
export function resolvePortalTarget(target: Element | string | undefined): Element {
  if (target === undefined) {
    return document.body;
  }

  if (typeof target !== 'string') {
    return target;
  }

  const found = document.querySelector(target);
  if (!found) {
    throw new Error(`The target "${target}" of @@portal matches no element of the document`);
  }

  return found;
}

/**
 * Appends a node to another one, moving it with `moveBefore` where the browser has it and the node is in the document,
 * so that the components it holds are not disconnected, which would destroy and render them again.
 *
 * @param parent - The new parent.
 * @param node - The node.
 */
function move(parent: Element | ShadowRoot, node: Node): void {
  node.isConnected && parent.isConnected && 'moveBefore' in parent ? parent.moveBefore(node, null) : parent.append(node);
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
