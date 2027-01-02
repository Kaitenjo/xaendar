import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import { getNodeScopes } from '../../../extension/utils/node-scopes/node-scopes.utils';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';

/**
 * Visits the nodes of a template, each one before the nodes it holds: the ones of a `@placeholder` and of a `<template>`
 * included, which the template renders elsewhere.
 *
 * @example
 * visitNodes(parseTemplate('<p>@client { <b></b> }</p>'), ({ type }) => types.push(type)); // p, @client, b
 *
 * @param nodes - The nodes.
 * @param visit - The function called with each node.
 * @param registry - The extensions, which tell the nodes of an extension holds.
 */
export function visitNodes(nodes: readonly ASTNode[], visit: (node: ASTNode) => void, registry?: ExtensionRegistry): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    visit(node);

    const nested = getNestedNodes(node, registry);
    for (let j = 0; nested && j < nested.length; j++) {
      visitNodes(nested[j], visit, registry);
    }
  }
}

/**
 * Returns the lists of nodes nested in a node.
 *
 * @param node - The node.
 * @param registry - The extensions.
 * @returns The lists, `undefined` when it holds none.
 */
export function getNestedNodes(node: ASTNode, registry?: ExtensionRegistry): Array<readonly ASTNode[]> | undefined {
  switch (node.type) {
    case ASTNodeType.Client:
      return node.placeholder ? [node.children, node.placeholder.children] : [node.children];

    case ASTNodeType.Try:
      return [node.children, node.catch.children];

    case ASTNodeType.Defer:
    case ASTNodeType.Await: {
      const lists: Array<readonly ASTNode[]> = [node.children];
      if (node.type === ASTNodeType.Defer && node.placeholder) {
        lists.push(node.placeholder.children);
      }

      if (node.loading) {
        lists.push(node.loading.children);
      }

      if (node.error) {
        lists.push(node.error.children);
      }

      return lists;
    }

    case ASTNodeType.If:
    case ASTNodeType.ElseIf:
      return node.alternate ? [node.children, [node.alternate]] : [node.children];

    case ASTNodeType.Switch:
      return node.children.map(({ children }) => children);

    case ASTNodeType.For:
      return node.empty ? [node.children, node.empty.children] : [node.children];

    case ASTNodeType.Element:
    case ASTNodeType.Else:
    case ASTNodeType.Template:
    case ASTNodeType.Hydrate:
      return [node.children];

    case ASTNodeType.Extension:
      return getNodeScopes(node, registry).scopes.map(({ nodes }) => nodes);

    default:
      return undefined;
  }
}
