import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';
import type { ExtensionNodeParts } from './extension-node-parts.type';

/**
 * Tells what a node of an extension holds: the expressions it evaluates and the scopes it opens. Given by an extension
 * whose nodes keep it in `data`, or in another shape than the one the generic parser gives (`parameters`, `children`,
 * `branches`), which the compiler reads when the extension gives none.
 *
 * @param node - The node.
 * @returns What it holds.
 */
export type ExtensionWalkFunction = (node: ExtensionNode) => ExtensionNodeParts;
