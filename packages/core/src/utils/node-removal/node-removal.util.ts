import { _EXTERNAL_REMOVALS_KEY } from '../../costants';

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
 * `globalThis` as the libraries independent of core count their removals on it (see {@link _EXTERNAL_REMOVALS_KEY}).
 */
type RemovalsHost = { [_EXTERNAL_REMOVALS_KEY]?: number };

/**
 * Removes a node the framework rendered from its parent, destroying the components it takes away with it, its own
 * element included: every node a block, a scope or a directive of the framework removes goes through it. A node the
 * application removes with the DOM APIs suspends its components instead, which keep their render and resume when the
 * node is inserted again (see `CustomElement`).
 *
 * @param parentNode - The node the node is inserted into.
 * @param node - The node.
 */
export function _removeNode(parentNode: Node, node: Node): void {
  removals++;
  try {
    parentNode.removeChild(node);
  } finally {
    removals--;
  }
}

/**
 * Empties a node the framework rendered into, as {@link _removeNode} removes a node: the components it held are destroyed.
 *
 * @param parentNode - The node.
 */
export function _removeChildren(parentNode: Element | ShadowRoot): void {
  removals++;
  try {
    parentNode.replaceChildren();
  } finally {
    removals--;
  }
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
