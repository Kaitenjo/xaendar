import { forEachChild, isIdentifier, isPropertyAccessExpression, isPropertyAssignment, type Node } from 'typescript';
import { readUnicodeEscapes } from '../unicode-escapes/unicode-escapes.utils';

/**
 * Matches `$event` read in the text of the handler of an event: not a member (`item.$event`, `item?.$event`), which a
 * dot comes before unless it ends a spread (`...$event`), nor part of another name.
 */
const HANDLER_EVENT = /(?<![\p{ID_Continue}$]|(?<!\.\.)\.)\$event(?![\p{ID_Continue}$])/u;

/**
 * Tells whether the handler of an event, the text before its call, reads `$event`: `$event.preventDefault`,
 * `find($event.target).select`, `handlers[$event.type]`, `handlers[[...$event.path][0]]`, also written with a Unicode escape (`\u0024event`), as the
 * code reads it. A wider answer only declares `$event` where nothing reads it (`log['$event']`).
 *
 * @param handler - The handler, as written.
 * @returns `true` if the handler reads `$event`.
 */
export function handlerReadsEvent(handler: string): boolean {
  return HANDLER_EVENT.test(readUnicodeEscapes(handler));
}

/**
 * Tells whether an argument of an event handler reads `$event`, whole or in part: `$event`, `$event.target`,
 * `format($event.detail)`, `{ $event }`. A property named `$event` (`item.$event`, `{ $event: 1 }`) is not a read.
 *
 * @param node - The argument, or a node inside it.
 * @returns `true` if the node reads `$event`.
 */
export function readsEvent(node: Node): boolean {
  if (isIdentifier(node)) {
    return node.text === '$event';
  }

  if (isPropertyAccessExpression(node)) {
    return readsEvent(node.expression);
  }

  if (isPropertyAssignment(node)) {
    return readsEvent(node.initializer);
  }

  return forEachChild(node, readsEvent) ?? false;
}
