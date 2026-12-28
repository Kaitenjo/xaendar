import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';
import type { ExtensionRegistry } from '../../registry/extension-registry.model';
import type { ExtensionNodeParts } from '../../types/extension-node-parts.type';

/**
 * Tells what a node of an extension holds, for every stage walking a template that reads the children of its nodes: the
 * expressions it evaluates where it is, and the scopes it opens. It is the one place the stages ask, where they read the
 * nodes of the compiler through a `switch` over their type: they read the nodes of an extension here, so that a block an
 * extension declares is walked as the ones of the compiler are, without a function per stage.
 *
 * The extension tells it with its `walk` function. Without one, the node is read as the generic parser writes it: its
 * parameters, and the ones of its branches, are expressions evaluated where it is, and its content and the one of each
 * branch a scope with no variable of its own.
 *
 * @example
 * getNodeScopes(node, registry); // { expressions: [{ expression: n, span }], scopes: [{ nodes: [...] }, { nodes: [...] }] }
 *
 * @param node - The node.
 * @param registry - The extensions: without one the node is read as the generic parser writes it.
 * @returns What the node holds.
 */
export function getNodeScopes(node: ExtensionNode, registry?: ExtensionRegistry): ExtensionNodeParts {
  const walk = registry?.getWalker(node);
  if (walk) {
    return walk(node);
  }

  const expressions = node.parameters.map(({ expression, span }) => ({ expression, span }));
  const scopes = [{ nodes: node.children }];
  for (let i = 0; i < node.branches.length; i++) {
    const { parameters, children } = node.branches[i];
    for (let j = 0; j < parameters.length; j++) {
      const { expression, span } = parameters[j];
      expressions.push({ expression, span });
    }

    scopes.push({ nodes: children });
  }

  return { expressions, scopes };
}
