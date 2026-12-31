import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ForNode } from '../../../parser/types/nodes/for-node.type';
import { FOR_IMPLICIT_VARIABLES, getImplicitNames } from '../../../parser/utils/for-variables/for-variables.utils';
import type { GeneratorContext } from '../../context/context';
import type { ForVariable } from '../../types/for-variable.type';
import { collectReadNames } from '../template-reads/template-reads.utils';

/**
 * Lists the variables of a `@for` its body reads, the ones the runtime creates for each item. A variable counts as read
 * when its name, or the alias the template gives it, is read anywhere in the body (see `collectReadNames`, whose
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

  const readImplicit = new Set<ForVariable>();
  for (const [name, implicit] of getImplicitNames(node)) {
    if (names.has(name)) {
      readImplicit.add(implicit);
    }
  }

  return read.concat(FOR_IMPLICIT_VARIABLES.filter(implicit => readImplicit.has(implicit)));
}

/**
 * Declares in the scope of the body of a `@for` the variables it reads, each one in its slot, which the alias of an
 * implicit variable reads too.
 *
 * @param node - The `@for` block.
 * @param read - The variables its body reads (see {@link getReadForVariables}).
 * @param context - The scope of the body.
 * @returns The identifier of each variable, at the same index.
 */
export function declareReadVariables({ itemAlias, implicitAliases }: ForNode, read: readonly ForVariable[], context: GeneratorContext): number[] {
  const ids = new Array<number>(read.length);
  for (let i = 0; i < read.length; i++) {
    const variable = read[i];
    const name = variable === 'item' ? itemAlias! : variable;
    context.addIdentifier(name, 'variable');
    ids[i] = context.idOf(name)!;

    const alias = variable === 'item' ? undefined : implicitAliases.get(variable);
    if (alias) {
      context.addAlias(alias, name);
    }
  }

  return ids;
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
