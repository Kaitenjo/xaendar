import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import { FOR_IMPLICIT_VARIABLES } from '../../../parser/utils/for-variables/for-variables.utils';
import type { ForVariable } from '../../types/for-variable.type';
import { collectReadNames } from '../template-reads/template-reads.utils';

/**
 * Lists the variables of a `@for` its body reads, the ones the runtime creates for each item. A variable counts as read
 * when its name, the alias the template gives it if any, is read anywhere in the body (see `collectReadNames`, whose
 * analysis is wider than needed, never narrower).
 *
 * @example
 * // @for (row of rows(); track row.id; i = $index) { <td (click)="pick(i)">{ row.name }</td> }
 * getReadForVariables(node); // ['item', '$index']
 *
 * @param node - The `@for` block.
 * @param registry - The extensions, which tell what the nodes of an extension read.
 * @returns The variables its body reads, the item first, then the implicit variables in the order of
 *   `FOR_IMPLICIT_VARIABLES`: the item only when the `@for` declares one.
 */
export function getReadForVariables(node: ForNode, registry?: ExtensionRegistry): ForVariable[] {
  const names = collectReadNames(node.children, registry);
  const read = new Array<ForVariable>();
  if (node.itemAlias && names.has(node.itemAlias)) {
    read.push('item');
  }

  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    const implicit = FOR_IMPLICIT_VARIABLES[i];
    if (names.has(node.implicitAliases.get(implicit) ?? implicit)) {
      read.push(implicit);
    }
  }

  return read;
}

/**
 * Writes the variables of a `@for` its body reads as the object literal of the `IterationVariables` of the runtime:
 * the variables, the first slots of the scope of the body in this order, and their identifiers, unique in the template,
 * at the same index. Both generators declare it once per template, as a constant of the module, which every item of the
 * `@for` reads.
 *
 * @example
 * // @for (row of rows(); track row.id; i = $index) { <td>{ i } { row.name }</td> }
 * writeIterationVariables(['item', '$index'], [0, 1]); // "{ used: ['item', '$index'], ids: [0, 1] }"
 *
 * @param read - The variables its body reads (see {@link getReadForVariables}).
 * @param ids - The identifier of each variable, at the same index.
 * @returns The object literal.
 */
export function writeIterationVariables(read: readonly ForVariable[], ids: readonly number[]): string {
  const used = read.map(variable => `'${variable}'`).join(', ');
  return `{ used: [${used}], ids: [${ids.join(', ')}] }`;
}
