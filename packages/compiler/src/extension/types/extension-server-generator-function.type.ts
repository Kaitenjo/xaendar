import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';

/**
 * Generates the code of a node of an extension for the server, as the states of the server generator of
 * `@xaendar/ssr-compiler` do: it receives the node, where it is rendered, its index, the generator context, the
 * function generating the code of children and whether the node is the last one of its parent, and returns the pieces of
 * code it writes (`ServerTransitionResult`). Typed there (`ServerExtensionFunction`), which `@xaendar/compiler`, which
 * the server generator depends on, cannot name.
 *
 * @param node - The node.
 * @param args - The arguments of the states of the server generator.
 * @returns The result of the state.
 */
export type ExtensionServerGeneratorFunction = (node: ExtensionNode, ...args: never[]) => unknown;
