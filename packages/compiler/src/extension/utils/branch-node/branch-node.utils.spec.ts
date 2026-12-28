import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { createRegistry } from '../create-registry/create-registry.utils';
import { toBranchNode } from './branch-node.utils';

describe('toBranchNode', () => {
  it('reads a branch as a node of its own, with its parameters and its content', () => {
    const [node] = parseTemplate('@shout (a) { x } @other { y }', createRegistry([fakeExtension])) as ExtensionNode[];
    const [other] = node.branches;

    const branch = toBranchNode(node, other);

    expect(branch).toMatchObject({ type: ASTNodeType.Extension, extension: '@acme/fake', kind: 'other', parameters: [], branches: [], span: other.span });
    expect(branch.children).toBe(other.children);
    expect(branch.children).not.toBe(node.children);
  });
});
