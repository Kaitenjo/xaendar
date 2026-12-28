import type { ExtensionBranchNode } from '../../../parser/types/nodes/extension-branch-node.type';
import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';

/**
 * Reads a branch of a node of an extension as a node of its own, with the parameters and the content of the branch, which
 * the generators and the type-check give to the function they render the content of a block with (a block of the compiler
 * has a node for each branch, an extension keeps them in the node of the block).
 *
 * @example
 * toBranchNode(node, node.branches[0]); // { ...node, parameters: other.parameters, children: other.children, branches: [], span: other.span }
 *
 * @param node - The node of the block.
 * @param branch - The branch.
 * @returns The node of the branch, of the kind of the branch.
 */
export function toBranchNode(node: ExtensionNode, branch: ExtensionBranchNode): ExtensionNode {
  return { ...node, kind: branch.kind, parameters: branch.parameters, children: branch.children, branches: [], span: branch.span };
}
