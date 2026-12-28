import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { defineExtension } from '../define-extension/define-extension.utils';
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

  it('writes the imports naming kinds only for a template holding a node of one of them', () => {
    const kinds = createRegistry([defineExtension({
      ...fakeExtension,
      name: '@acme/kinds',
      runtimeImports: { client: [{ module: '@acme/kinds/shout', names: ['_a'], kinds: ['shout'] }, { module: '@acme/kinds/any', names: ['_b'] }, { module: '@acme/kinds/bang', names: ['_c'], kinds: ['bang', 'other'] }] }
    })]);

    expect(getRuntimeImportLines(parseTemplate('@shout (a) { x } @bang 1;', kinds), kinds, 'client')).toEqual(['import { _a } from \'@acme/kinds/shout\';', 'import { _b } from \'@acme/kinds/any\';', 'import { _c } from \'@acme/kinds/bang\';']);
    expect(getRuntimeImportLines(parseTemplate('<p>@shout (a) { x }</p>', kinds), kinds, 'client')).toEqual(['import { _a } from \'@acme/kinds/shout\';', 'import { _b } from \'@acme/kinds/any\';']);
    expect(getRuntimeImportLines(parseTemplate('@bang 1;', kinds), kinds, 'client')).toEqual(['import { _b } from \'@acme/kinds/any\';', 'import { _c } from \'@acme/kinds/bang\';']);
  });

  it('writes nothing for a template without a node of an extension', () => {
    expect(getRuntimeImportLines(parseTemplate('<p>x</p>', registry), registry, 'client')).toEqual([]);
  });

  it('writes nothing without extensions', () => {
    expect(getRuntimeImportLines(parseTemplate('<p>x</p>'), createRegistry(), 'server')).toEqual([]);
  });
});
