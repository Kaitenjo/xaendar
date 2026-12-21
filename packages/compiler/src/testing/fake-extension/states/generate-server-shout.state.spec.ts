import { describe, expect, it, vi } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import { createRegistry } from '../../../extension/utils/create-registry/create-registry.utils';
import { GeneratorContext } from '../../../generator/context/context';
import type { ExtensionNode } from '../../../parser/types/nodes/extension-node.type';
import { fakeExtension } from '../fake-extension.constant';
import { generateServerShout } from './generate-server-shout.state';

const registry = createRegistry([fakeExtension]);
const cache = { getOrInsert: vi.fn(), getImport: vi.fn(), set: vi.fn() };

/**
 * Generates the code of the first node of a template, as the server generator calls the state.
 */
const generate = (template: string, last = false) => {
  const context = new GeneratorContext(cache);
  context.registry = registry;
  context.addSignalClassField('name');
  const [node] = parseTemplate(template, registry) as ExtensionNode[];
  return generateServerShout(node, { id: 'root', tag: 'p' }, '0', context, undefined, last);
};

describe('generateServerShout', () => {
  it('reads the text once, in capitals, and renders the content with it or the branch when it is empty', () => {
    const { pieces, functionsToProcess } = generate('@shout (name()) { {loud} } @other { x }');

    expect(pieces).toEqual([{
      statement: [
        'const shout0$loud = _shoutUpper(this.name());',
        'if (shout0$loud) {',
        '  shout0.call(this, out, context, shout0$loud);',
        '} else {',
        '  shoutOther0.call(this, out, context);',
        '}'
      ].join('\n')
    }]);
    expect([...functionsToProcess.keys()]).toEqual(['shout0', 'shoutOther0']);
    expect(functionsToProcess.get('shout0')).toMatchObject({ args: ['out', 'parentContext', 'loud'], fn: { precode: 'context[5] = loud;', parent: { id: 'shout0', tag: 'p', end: false } } });
    expect(functionsToProcess.get('shoutOther0')).toMatchObject({ args: ['out', 'parentContext'], fn: { parent: { id: 'shoutOther0', tag: 'p', end: false } } });
  });

  it('writes no branch and no variable the content does not read, and ends where its parent does', () => {
    const { pieces, functionsToProcess } = generate('@shout (name()) { x }', true);

    expect(pieces[0].statement).toBe('const shout0$loud = _shoutUpper(this.name());\nif (shout0$loud) {\n  shout0.call(this, out, context, shout0$loud);\n}');
    expect([...functionsToProcess.keys()]).toEqual(['shout0']);
    expect(functionsToProcess.get('shout0')?.fn.precode).toBeUndefined();
    expect(functionsToProcess.get('shout0')?.fn.parent.end).toBe(true);
  });
});
