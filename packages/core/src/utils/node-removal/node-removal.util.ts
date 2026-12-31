import { membersOf } from '@xaendar/internals/dom';
import { _EXTERNAL_REMOVALS_KEY } from '../../costants';
import { discard } from '../discard/discard.util';

/**
 * How many removals of the framework are running (see {@link _removeNode}): above 0, a component disconnected meanwhile
 * is destroyed; at 0, the code of the application removed it with the DOM APIs, and it is suspended (see
 * `CustomElement`).
 *
 * N.B. Deliberate: a counter of the module instead of a mark on the nodes. The browser runs the reactions of the custom
 * elements a removal disconnects, the ones in the shadow roots of the subtree included, before the method removing the
 * node returns, so the counter covers every component the removal takes away, and only them. Do not mark the elements.
 */
let removals = 0;

/**
 * Whether the framework is moving a node (see {@link _moveNode}): a component disconnected meanwhile is still in the
 * document.
 */
let moving = false;

/**
 * Whether a component was suspended on the page (see {@link noteSuspension}): until one is, a removal has nothing more
 * to look for.
 */
let suspensions = false;

/**
 * `globalThis` as the libraries independent of core count their removals on it (see {@link _EXTERNAL_REMOVALS_KEY}).
 */
type RemovalsHost = { [_EXTERNAL_REMOVALS_KEY]?: number };

/**
 * Removes a node the framework rendered from its parent, destroying the components it takes away with it, its own
 * element included: every node a block, a scope or a directive of the framework removes goes through it. A node the
 * application removes with the DOM APIs suspends its components instead, which keep their render and resume when the
 * node is inserted again (see `CustomElement`). The components of a node inside one the application took out of the
 * document that way are suspended already, and nothing disconnects them again: they are destroyed too (see `discard`).
 *
 * @param parentNode - The node the node is inserted into.
 * @param node - The node.
 */
export function _removeNode(parentNode: Node, node: Node): void {
  removals++;
  try {
    membersOf(parentNode).removeChild(node);
  } finally {
    removals--;
  }

  if (suspensions && node instanceof Element && !membersOf(parentNode).isConnected) {
    discard(node);
  }
}

/**
 * Tells that a component is suspended, so that the removals look for the ones they no longer disconnect (see
 * {@link _removeNode}).
 */
export function noteSuspension(): void {
  suspensions = true;
}

/**
 * Empties a node the framework rendered into, as {@link _removeNode} removes a node: the components it held are destroyed.
 *
 * @param parentNode - The node.
 */
export function _removeChildren(parentNode: Element | ShadowRoot): void {
  removals++;
  try {
    membersOf(parentNode).replaceChildren();
  } finally {
    removals--;
  }
}

/**
 * Moves a node the framework rendered to another place. In the document before and after, the components it takes along
 * keep their render, their state and their effects, and run no hook, in every browser: `moveBefore` tells them nothing
 * in Chromium, but Firefox disconnects and connects again the ones inside the shadow root of a component moved, as
 * `insertBefore` does with every one of them in the browsers without `moveBefore`, Safari (see {@link isFrameworkMove}).
 *
 * A node out of the document, as the row of a `@for` code took out of it, going out of it, or coming from another one
 * (an `<iframe>`, a picture-in-picture window), is inserted as any node is: `moveBefore` refuses it, and the components
 * entering the document resume.
 *
 * N.B. Deliberate: from an element to a shadow root itself it is moved with `insertBefore` too, which loses what the browser
 * keeps (the focus, a scroll, an open popover): Chromium crashes, with the whole tab, when `moveBefore` takes the focus there.
 *
 * @param parentNode - The node the node is inserted into.
 * @param node - The node.
 * @param reference - The node to move it before, `null` to move it to the end.
 */
export function _moveNode(parentNode: Node & ParentNode, node: Node, reference: Node | null): void {
  const parent = membersOf(parentNode);
  const members = membersOf(node);
  if (!members.isConnected || !parent.isConnected || members.ownerDocument !== parent.ownerDocument) {
    parent.insertBefore(node, reference);
    return;
  }

  // The type of an element is lower than the one of a shadow root
  const crashes = members.parentNode!.nodeType < parent.nodeType;
  const outer = moving;
  moving = true;
  try {
    !crashes && typeof parent.moveBefore === 'function' ? parent.moveBefore(node, reference) : parent.insertBefore(node, reference);
  } finally {
    moving = outer;
  }
}

/**
 * Tells whether the framework is moving a node, so that a component the browser disconnects and connects again
 * meanwhile stays as it is, instead of being suspended and resumed.
 *
 * @returns `true` while the framework moves a node.
 */
export function isFrameworkMove(): boolean {
  return moving;
}

/**
 * Tells whether a removal of the framework is running, so that a component disconnected now is destroyed instead of
 * suspended: one of core, or one a library independent of core counts on `globalThis` (see
 * {@link _EXTERNAL_REMOVALS_KEY}).
 *
 * @returns `true` while the framework removes a node.
 */
export function isFrameworkRemoval(): boolean {
  return removals > 0 || ((globalThis as RemovalsHost)[_EXTERNAL_REMOVALS_KEY] ?? 0) > 0;
}

/**
 * Runs code as a removal of the framework: the components it disconnects are destroyed, as {@link _removeNode} destroys
 * them. For the code calling the reactions of the custom elements itself, where the DOM does not (happy-dom with a
 * customized built-in element).
 *
 * @param run - The code.
 * @param argument - What the code receives.
 * @throws The error of the code.
 */
export function asFrameworkRemoval<Argument>(run: (argument: Argument) => void, argument: Argument): void {
  removals++;
  try {
    run(argument);
  } finally {
    removals--;
  }
}

/**
 * Runs code of the application while a removal of the framework disconnects a component (its `onDestroy`), as outside
 * of it: a node the code removes with the DOM APIs suspends its components, as anywhere else.
 *
 * @param run - The code.
 * @param argument - What the code receives.
 * @throws The error of the code.
 */
export function outsideRemoval<Argument>(run: (argument: Argument) => void, argument: Argument): void {
  const running = removals;
  const host = globalThis as RemovalsHost;
  const external = host[_EXTERNAL_REMOVALS_KEY];
  removals = 0;
  if (external) {
    host[_EXTERNAL_REMOVALS_KEY] = 0;
  }

  try {
    run(argument);
  } finally {
    removals = running;
    if (external) {
      host[_EXTERNAL_REMOVALS_KEY] = external;
    }
  }
}
