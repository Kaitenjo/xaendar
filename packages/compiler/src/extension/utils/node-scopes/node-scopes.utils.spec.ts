import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { createRegistry } from '../create-registry/create-registry.utils';
import { getNodeScopes } from './node-scopes.utils';

const registry = createRegistry([fakeExtension]);
const parse = (template: string) => parseTemplate(template, registry) as ExtensionNode[];

describe('getNodeScopes', () => {
  it('asks the extension what its node holds', () => {
    const [node] = parse('@shout (a) { x } @other { y }');

    const { expressions, scopes } = getNodeScopes(node, registry);

    expect(expressions).toHaveLength(1);
    expect(scopes).toEqual([
      { nodes: node.children, variables: [{ name: 'loud', role: 'the text of the @shout' }] },
      { nodes: node.branches[0].children }
    ]);
  });

  it('reads a node whose extension says nothing as the generic parser writes it, the parameters of its branches too', () => {
    const [node] = parse('@shout (a) { x } @other { y }');
    const generic = createRegistry([{ ...fakeExtension, walk: undefined }]);
    const branch = { ...node.branches[0], parameters: node.parameters };

    const { expressions, scopes } = getNodeScopes({ ...node, branches: [branch] }, generic);

    expect(expressions.map(({ span }) => span)).toEqual([node.parameters[0].span, node.parameters[0].span]);
    expect(scopes).toEqual([{ nodes: node.children }, { nodes: branch.children }]);
  });

  it('reads a node as the generic parser writes it without a registry', () => {
    const [node] = parse('@shout (a) { x }');

    expect(getNodeScopes(node).scopes).toEqual([{ nodes: node.children }]);
    expect(getNodeScopes(node).expressions).toHaveLength(1);
  });
});
