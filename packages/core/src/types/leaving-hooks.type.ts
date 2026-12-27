import type { _Context } from './context.type';

/**
 * What lets the nodes registered with `onLeave` wait before leaving the DOM: the functions of `utils/leaving`, which the
 * first node registered installs (see `installLeaving`), so that an application registering none bundles none of them.
 */
export type LeavingHooks = {
  /**
   * Tells whether the nodes at the top of a scope may have registered a handler, which clearing the scope then reads.
   */
  readonly holds: (scope: _Context) => boolean;
  /**
   * Starts the exit of a node at the top of a scope being cleared, returning whether the node, or the one standing for it
   * (`removed`), stays, no longer removed by the scope.
   */
  readonly start: (node: Element, removed: ChildNode, parentNode: Node, holder: _Context) => boolean;
  /**
   * Forgets a scope cleared, whose nodes are gone: the next handler registered in it marks it again.
   */
  readonly forget: (scope: _Context) => void;
  /**
   * Tells whether a node is leaving the DOM.
   */
  readonly has: (node: Node) => boolean;
  /**
   * Tells whether an element is leaving the DOM, or inside a node leaving it.
   */
  readonly goesWith: (element: Element) => boolean;
  /**
   * Leaves the elements going with the nodes leaving out of the ones a query found: the same array while none leaves.
   */
  readonly without: <Found extends Element>(elements: Found[]) => Found[];
};
