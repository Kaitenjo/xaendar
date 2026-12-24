import { ROWS_OBSERVER } from '../../costants';
import type { _RowsObserver } from '../../types/rows-observer.type';

/**
 * A node holding the observer of its rows.
 */
type ObservedNode = Node & { [ROWS_OBSERVER]?: _RowsObserver | undefined };

/**
 * Registers the observer of the rows a node holds, told right before a `@for` rendering into the node changes them, or a
 * node that waited to leave is removed from it. A node has one observer: the next one replaces it.
 *
 * N.B. Deliberate, to save memory and time: the observer is a property of the node, so that a `@for` whose rows nobody
 * observes pays one read per update and nothing in its state. Do not keep it in the container.
 *
 * @param parentNode - The node the rows are inserted into.
 * @param observer - The observer, `undefined` for none.
 */
export function _observeRows(parentNode: Node, observer: _RowsObserver | undefined): void {
  (parentNode as ObservedNode)[ROWS_OBSERVER] = observer;
}

/**
 * Gives the observer of the rows a node holds.
 *
 * @param parentNode - The node the rows are inserted into.
 * @returns The observer, `undefined` without one.
 */
export function _rowsObserver(parentNode: Node): _RowsObserver | undefined {
  return (parentNode as ObservedNode)[ROWS_OBSERVER];
}
