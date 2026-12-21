import type { ExtensionNode, GeneratorTransitionFunctionReturnType } from '../../../extension-api';

/**
 * Generates the code of a `@bang` for the browser: a call of the helper of the extension, with the count.
 *
 * @param node - The node of kind `bang`.
 * @param parentNode - The identifier of the node the marks are rendered into.
 * @param _index - Unused.
 * @param _generatorContext - Unused.
 * @param anchor - The node the marks are rendered before.
 * @returns The code.
 */
export async function generateBang(node: ExtensionNode, parentNode: string, _index: string, _generatorContext: unknown, anchor: string | null): Promise<GeneratorTransitionFunctionReturnType> {
  return { code: [`_shoutBang(${parentNode}, context, ${node.data['count']}, ${anchor});`] };
}
