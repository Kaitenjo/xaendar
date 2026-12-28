import type { ExtensionNode } from '../../../extension-api';

/**
 * Generates the code of a `@bang` for the server: the marks, written as they are.
 *
 * @param node - The node of kind `bang`.
 * @returns The code, in the shape the server generator of `@xaendar/ssr-compiler` reads.
 */
export function generateServerBang(node: ExtensionNode): { pieces: Array<{ html: string }> } {
  return { pieces: [{ html: '!'.repeat(node.data['count'] as number) }] };
}
