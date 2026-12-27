import { CLEANUP, LAYOUT, LEAVE_HANDLER, PARENT } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import type { LeavingHooks } from '../../types/leaving-hooks.type';
import type { LeavingNode } from '../../types/leaving-node.type';
import { EMPTY_LAYOUT, installLeaving, pushCleanup, removeCleanup } from '../context/context.util';
import { discard } from '../discard/discard.util';
import { _removeNode } from '../node-removal/node-removal.util';
import { reportError } from '../report-error/report-error.util';
import { _rowsObserver } from '../rows-observer/rows-observer.util';

/**
 * The longest time, in milliseconds, a node waits before leaving the DOM (see `onLeave`): once it has passed, the node
 * is removed even when the promise of its handler has not settled, so that a promise never settling does not keep it
 * forever.
 */
export const LEAVE_TIMEOUT = 5000;

/**
 * The scopes whose nodes may have registered a handler with `onLeave`: clearing one of them reads the handler of the
 * nodes at its top (see {@link markLeavingScope}).
 *
 * N.B. Deliberate, to save memory and time: a set of the module, instead of a slot of every scope or a read of every
 * node removed, which every scope and every node paid, though only the applications animating the exit of their elements
 * need it. Do not give the scopes a slot for it, nor read the handler of every node. A scope leaves the set when it is
 * cleared, since a `WeakSet` gives back the room of an entry only when the entry is deleted: do not leave it to the
 * garbage collector.
 */
const leavingScopes = new WeakSet<_Context>();

/**
 * Whether a handler was registered without a scope telling where its element is (see {@link markLeavingScope}): from
 * then on, clearing any scope reads the handlers of the nodes at its top, which is slower, never wrong.
 */
let everyScopeLeaves = false;

/**
 * The nodes waiting before leaving the DOM (see `onLeave`): the blocks and the queries pass over them, as they are no
 * longer part of the template.
 *
 * N.B. Deliberate, to save memory: a set of the module instead of a mark on the nodes. Do not mark the nodes.
 */
const leavingNodes = new Set<Node>();

/**
 * The comment inserted and removed at once beside a node starting to leave (see {@link wakeQueries}), created by the
 * first one.
 */
let wakeMarker: Comment | null = null;

/**
 * What clearing a scope, the blocks and the queries read of the nodes leaving, installed by {@link markLeavingScope}.
 */
const HOOKS: LeavingHooks = {
  holds: scope => everyScopeLeaves || leavingScopes.has(scope),
  start: startLeaving,
  forget: scope => leavingScopes.delete(scope),
  has: node => leavingNodes.has(node),
  goesWith: insideLeaving,
  without: elements => leavingNodes.size === 0 ? elements : elements.filter(element => !insideLeaving(element))
};

/**
 * Marks the scope tracking the element a directive starting registers a handler on with `onLeave` (see
 * {@link leavingScopes}): the scope the directive starts in, or, for the scope the runtime creates to apply a branch of
 * a conditional binding, which tracks no node, the first scope up the chain of the declaring scopes it does not create
 * so: the one of the element. A scope holding the element in the area of a branch rendered inline is marked too.
 *
 * Without a scope, as for a handler registered outside of the start of a directive, or for the host directives of a
 * component, which start in a scope of their own while another template tracks their element, every scope reads the
 * handlers of its nodes from then on.
 *
 * It installs what lets the nodes wait (see `installLeaving`), which nothing else reaches: an application calling no
 * `onLeave` bundles nothing of this module.
 *
 * @param scope - The scope the directive starts in, `null` when none is known.
 */
export function markLeavingScope(scope: _Context | null): void {
  installLeaving(HOOKS);
  let current = scope;
  while (current && current[LAYOUT] === EMPTY_LAYOUT) {
    current = current[PARENT];
  }

  current === null ? everyScopeLeaves = true : leavingScopes.add(current);
}

/**
 * Starts the exit of a node at the top of a scope being cleared, when it registered a handler with `onLeave`: calls the
 * handler and, when it returns a promise, keeps the node in the DOM, leaving, until the promise settles or
 * {@link LEAVE_TIMEOUT} passes, held by the scope holding the block, which removes it at once when it is cleared. The
 * queries stop finding it at once (see {@link wakeQueries}).
 *
 * An error the handler throws, or a promise it rejects with, is reported as the one of an effect, in a microtask of its
 * own, and the node leaves anyway. A value that is not a promise lets it go at once, as none. A handler wrapping
 * `removed` where it is leaves through the wrapper, which stands for it from then on. A handler moving it elsewhere (a
 * layer above the page) takes charge of it: the block no longer removes it.
 *
 * @param node - The node.
 * @param removed - The node removed once it left: the node, or the one standing for it elsewhere (see `_placeNode`).
 * @param parentNode - The node `removed` is inserted into.
 * @param holder - The scope holding the block the node belonged to.
 * @returns `true` when the node stays, leaving or moved by the handler; `false` when it has to be removed at once.
 */
function startLeaving(node: Element, removed: Element, parentNode: Node, holder: _Context): boolean {
  const handler = (node as Partial<Record<typeof LEAVE_HANDLER, LeaveHandler>>)[LEAVE_HANDLER];
  if (handler === undefined) {
    return false;
  }

  const previous = removed.previousSibling;
  const next = removed.nextSibling;
  let result: unknown;
  try {
    result = handler(node);
  } catch (error) {
    reportError(error);
  }

  // Only a promise keeps the node: anything else lets it go at once
  const promise = typeof (result as Partial<Promise<void>> | null | undefined)?.then === 'function' ? result as Promise<void> : undefined;
  let leavingNode: Element = node;
  let leavingRemoved = removed;
  if (removed.parentNode !== parentNode) {
    // Wrapped where it is, as to animate its collapse, the node leaves through the wrapper in its place
    const wrapper = wrapperOf(removed, parentNode, previous, next);
    if (wrapper === null) {
      promise?.then(undefined, reportError);
      return true;
    }

    leavingNode = wrapper;
    leavingRemoved = wrapper;
    if (!promise) {
      _removeNode(parentNode, wrapper);
      return true;
    }
  }

  if (!promise) {
    return false;
  }

  const leaving: LeavingNode = { node: leavingNode, removed: leavingRemoved, parentNode, holder, timer: undefined, dispose: disposeLeaving, suspend: finishLeavingNow };
  leavingNodes.add(leavingNode);
  pushCleanup(holder, CLEANUP, leaving);
  leaving.timer = setTimeout(finishLeaving, LEAVE_TIMEOUT, leaving, false);
  promise.then(() => finishLeaving(leaving, false), (error: unknown) => {
    reportError(error);
    finishLeaving(leaving, false);
  });

  wakeQueries(parentNode, leavingRemoved);
  return true;
}

/**
 * Finds the element a handler wrapped a node leaving into, where the node was (see {@link startLeaving}): between the
 * siblings the node had, holding it. A node moved elsewhere, a sibling holding it included, has none.
 *
 * @param removed - The node leaving, no longer in its parent.
 * @param parentNode - The node it was inserted into.
 * @param previous - The sibling before it, before its handler ran.
 * @param next - The sibling after it, before its handler ran.
 * @returns The wrapper, `null` when the node was moved elsewhere.
 */
function wrapperOf(removed: Element, parentNode: Node, previous: ChildNode | null, next: ChildNode | null): Element | null {
  const placed = previous === null ? parentNode.firstChild : previous.nextSibling;
  return placed !== null && placed !== next && placed.parentNode === parentNode && placed.nextSibling === next && placed.contains(removed) ? placed as Element : null;
}

/**
 * Removes a node once it has left (see {@link startLeaving}), or the node standing for it, when it is still in the node
 * it was inserted into: its handler settled, {@link LEAVE_TIMEOUT} passed, or the scope holding it is cleared. Only the
 * first of them counts.
 *
 * Removed from a tree taken out of the document meanwhile with the DOM APIs, the node tells its components nothing: they
 * are suspended, or about to be, and destroyed here.
 *
 * @param leaving - The node leaving.
 * @param held - Whether the scope holding it is being cleared, running its cleanups, which drops them all.
 */
function finishLeaving(leaving: LeavingNode, held: boolean): void {
  const { node, removed, parentNode, holder } = leaving;
  if (!leavingNodes.delete(node)) {
    return;
  }

  clearTimeout(leaving.timer);
  if (!held) {
    removeCleanup(holder, leaving);
  }

  if (removed.parentNode === parentNode) {
    // The rows beside it take its place: not when all of them go with the scope holding them
    if (!held) {
      _rowsObserver(parentNode)?.rowsChange(true);
    }

    _removeNode(parentNode, removed);
    if (!parentNode.isConnected) {
      discard(removed);
    }
  }
}

/**
 * Removes a node leaving at once, as the scope holding the block it belonged to is cleared (see `LeavingNode.dispose`).
 *
 * N.B. Deliberate, to save memory: a function of the module, called with the node leaving as `this`, instead of a
 * closure created for each node. Do not create the `dispose` in {@link startLeaving}.
 *
 * @param this - The node leaving.
 */
function disposeLeaving(this: LeavingNode): void {
  finishLeaving(this, true);
}

/**
 * Removes a node leaving at once, as the component holding the scope it is held by is suspended (see
 * `LeavingNode.suspend`): a suspended component holds no timer, and its exit would go on out of the document anyway.
 *
 * @param this - The node leaving.
 */
function finishLeavingNow(this: LeavingNode): void {
  finishLeaving(this, false);
}

/**
 * Wakes the queries observing the DOM a node starting to leave is in: the node stays, so nothing tells them it changed.
 * A comment is inserted beside it and removed at once, a change of the children of its node, which the queries observe,
 * and they read the DOM again, leaving out the nodes leaving (see `withoutLeaving`).
 *
 * N.B. Deliberate, to save memory and time: a change of the DOM the observers of the queries already watch, instead of
 * a list of the queries of every component to notify, which every query would join. Do not register the queries.
 *
 * @param parentNode - The node the node leaving is inserted into.
 * @param node - The node leaving.
 */
function wakeQueries(parentNode: Node, node: Node): void {
  wakeMarker ??= document.createComment('');
  parentNode.insertBefore(wakeMarker, node);
  parentNode.removeChild(wakeMarker);
}

/**
 * Tells whether an element is leaving the DOM, or inside a node leaving it.
 *
 * @param element - The element.
 * @returns `true` when the element goes with a node leaving.
 */
function insideLeaving(element: Element): boolean {
  for (const node of leavingNodes) {
    if (node.contains(element)) {
      return true;
    }
  }

  return false;
}
