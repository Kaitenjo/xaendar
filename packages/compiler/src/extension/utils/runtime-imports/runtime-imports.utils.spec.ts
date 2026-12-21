import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { fakeExtension } from '../../../testing/fake-extension/fake-extension.constant';
import { createRegistry } from '../create-registry/create-registry.utils';
import { getRuntimeImportLines } from './runtime-imports.utils';

const registry = createRegistry([fakeExtension]);

describe('getRuntimeImportLines', () => {
  it('writes the imports of the helpers of the extensions the template holds a node of, for the browser or the server', () => {
    const ast = parseTemplate('<p>@shout (a) { x }</p>', registry);

    expect(getRuntimeImportLines(ast, registry, 'client')).toEqual(['import { _shout, _shoutBang } from \'@acme/fake/runtime\';']);
    expect(getRuntimeImportLines(ast, registry, 'server')).toEqual(['import { _shoutUpper } from \'@acme/fake/server\';']);
  });

  it('writes nothing for a template without a node of an extension', () => {
    expect(getRuntimeImportLines(parseTemplate('<p>x</p>', registry), registry, 'client')).toEqual([]);
  });

  it('writes nothing without extensions', () => {
    expect(getRuntimeImportLines(parseTemplate('<p>x</p>'), createRegistry(), 'server')).toEqual([]);
  });
});
