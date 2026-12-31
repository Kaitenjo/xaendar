import type { ForImplicitVariables } from '../../types/nodes/for-implicit-variables.type';
import type { ForNode } from '../../types/nodes/for-node.type';

/**
 * The implicit variables declared by every `@for` block.
 */
export const FOR_IMPLICIT_VARIABLES: readonly ForImplicitVariables[] = ['$index', '$first', '$last', '$even', '$odd', '$count'];

/**
 * What tells the variables a `@for` declares.
 */
type ForDeclaration = Pick<ForNode, 'itemAlias' | 'implicitAliases' | 'itemOnly'>;

/**
 * Returns the names the implicit variables of a `@for` are read by, whether its body reads them or not: their own, then the
 * aliases the template gives them. A variable with an alias keeps its own name, so that in a nested `@for` it never is
 * the one of the enclosing list.
 *
 * @example
 * // @for (row of rows(); track row.id; i = $index) { … }
 * getImplicitNames(node); // Map { '$index' => '$index', '$first' => '$first', …, 'i' => '$index' }
 *
 * @param node - The `@for` block, or the variables it declares.
 * @returns The variable each name reads, by name.
 */
export function getImplicitNames({ implicitAliases, itemOnly }: Omit<ForDeclaration, 'itemAlias'>): Map<string, ForImplicitVariables> {
  const names = new Map<string, ForImplicitVariables>();
  if (itemOnly) {
    return names;
  }

  for (let i = 0; i < FOR_IMPLICIT_VARIABLES.length; i++) {
    names.set(FOR_IMPLICIT_VARIABLES[i], FOR_IMPLICIT_VARIABLES[i]);
  }

  for (const [implicit, alias] of implicitAliases) {
    names.set(alias, implicit);
  }

  return names;
}

/**
 * Returns the names of the variables a `@for` block declares: the item alias, then the implicit variables and their
 * aliases (see {@link getImplicitNames}).
 *
 * @param node - The `@for` block, or the variables it declares.
 * @returns The names of the variables.
 */
export function getForVariables(node: ForDeclaration): string[] {
  const names = getImplicitNames(node).keys();
  return node.itemAlias ? [node.itemAlias, ...names] : [...names];
}
