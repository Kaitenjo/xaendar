import { plain, type ExtensionNode, type Line } from '../../../extension-api';

/**
 * Type-checks a `@bang`: it reads nothing of the component, and writes no more than a comment, which the line of the
 * type-check keeps to say it was read.
 *
 * @param node - The node of kind `bang`.
 * @returns The line.
 * @throws When it writes no mark.
 */
export function typeCheckBang(node: ExtensionNode): Line[] {
  if (!node.data['count']) {
    throw new Error('@bang writes at least one mark: write @bang 1; or more', { cause: node.span });
  }

  return [plain(`// @bang ${node.data['count']}`)];
}
