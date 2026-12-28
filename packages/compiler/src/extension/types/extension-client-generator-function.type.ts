import type { GeneratorContext } from '../../generator/context/context';
import type { GeneratorTransitionFunctionReturnType } from '../../generator/types/generator-transition-function-return-type.type';
import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';

/**
 * Generates the code of a node of an extension for the browser, as the states of the client generator do (see
 * `GeneratorTransitionFunction`): the lines written where the node is, and the functions to write for its content, which
 * the generator then fills with the code of its children.
 *
 * @param node - The node.
 * @param parentNode - Variable name of the parent DOM node.
 * @param index - The index of the node among its siblings.
 * @param generatorContext - The scope the node is in.
 * @param anchor - The name of the anchor variable the node is rendered before, or `null` to append it.
 * @param separated - Whether the server writes `<!---->` before the node.
 * @param last - Whether the node is the last one of its parent.
 * @returns The generated code, `undefined` when it writes none.
 */
export type ExtensionClientGeneratorFunction = (node: ExtensionNode, parentNode: string, index: string, generatorContext: GeneratorContext, anchor: string | null, separated: boolean, last: boolean) => Promise<GeneratorTransitionFunctionReturnType | undefined>;
