import { membersOf } from '@xaendar/internals/dom';
import { CONTAINER_SLOTS, CONTENT, KEYS, LAYOUT, PARENT, PARENT_NODE } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { _Context } from '../../types/context.type';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * In development, the node a `@for` renders its rows into while it creates one, `null` otherwise (see `_creatingRow`).
 */
let rowParentNode: Node | null = null;

/**
 * Tells, in development, the node a `@for` renders its rows into while it creates one: its container holds a row only
 * once it is rendered, while the directives at its top check it as it renders (see {@link _assertPortable}).
 *
 * @param parentNode - The node the `@for` renders its rows into, or the one given before once the row is created.
 * @returns The node given before: a row may hold a `@for` creating its own rows.
 */
export function _creatingRow(parentNode: Node | null): Node | null {
  const outer = rowParentNode;
  rowParentNode = parentNode;
  return outer;
}

/**
 * Ensures, in development, that a directive moving its element elsewhere in the DOM (`@@portal` of
 * `@xaendar/directives`) is not applied to an element at the top of a row of a `@for`: the `@for` moves the nodes of a
 * row when the items change, and would put the element back, or take the place of the row from it. An element inside
 * the row moves with the element holding it, which stays in the row.
 *
 * @param directive - The directive, connected: its context is the one rendering its element.
 * @throws When the element is a node at the top of a row of a `@for`, in development.
 */
export function _assertPortable(directive: CustomDirective): void {
  if (!DEV_MODE) {
    return;
  }

  const { element } = directive;
  // The context the template runtime connected the directive with (see `DIRECTIVE_CONNECT`)
  const context = (directive as unknown as { _xdContext: _Context })._xdContext;
  const parentNode = membersOf(element).parentNode;
  /*
    A node at the top of the row of the `@for` is inserted into the node the `@for` renders its rows into: while it
    creates a row, every node inserted there is at the top of the row
  */
  let atTop = rowParentNode !== null && parentNode === rowParentNode;
  for (let scope: _Context | null = context; !atTop && scope && scope[PARENT_NODE] === parentNode; scope = scope[PARENT]) {
    const parent = scope[PARENT];
    atTop = !!parent && isForRow(parent, scope);
  }

  if (atTop) {
    throw new Error(`<${element.localName}> applies @@portal at the top of a row of a @for, which moves the nodes of its rows when the items change: apply it to an element inside the row`);
  }
}

/**
 * Tells whether a scope is a row of a `@for` of another one, rendered: a container of the other one holds it among its
 * rows, its keys an array (see `_for`).
 *
 * @param parent - The scope that may hold the `@for`.
 * @param scope - The scope.
 * @returns `true` for a row.
 */
function isForRow(parent: _Context, scope: _Context): boolean {
  const { containers } = parent[LAYOUT];
  if (containers === undefined) {
    return false;
  }

  for (let i = containers; i < parent.length; i += CONTAINER_SLOTS) {
    const content = parent[i + CONTENT];
    if (Array.isArray(parent[i + KEYS]) && (content as _Context[]).includes(scope)) {
      return true;
    }
  }

  return false;
}
