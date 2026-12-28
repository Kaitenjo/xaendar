import { describe, expect, it } from 'vitest';
import { compileWith } from '../../utils/compile-with/compile-with.utils';
import { fakeExtension } from '../fake-extension.constant';

describe('generateShout', () => {
  it('declares the text, the content and the branch, and gives the content the text as loud', async () => {
    const { client, diagnostics } = await compileWith([fakeExtension], '@shout (name()) { <b>{loud}</b> } @other { nobody }\n@bang 3;', { signals: ['name'] });

    expect(diagnostics).toEqual([]);
    expect(client).toContain('const shout0$shout = { value: shout0$value, content: shout0, other: shoutOther0 };');
    expect(client).toContain('_shout(root, context, null, shout0$shout);');
    // The content reads loud: it is declared in the scope of the content, which fills it from the parameter
    expect(client).toContain('function shout0(shout0, parentContext, anchor, nodeStrategy, loud) {');
    expect(client).toContain('context[5] = loud;');
    expect(client).toContain('function shoutOther0(shoutOther0, parentContext, anchor, nodeStrategy) {');
    expect(client).toContain('function shout0$value(context) {\n  return this.name();\n}');
  });

  it('keeps no value its content does not read, and marks the last block of its parent', async () => {
    const { client } = await compileWith([fakeExtension], '@shout (name()) { x }', { signals: ['name'] });

    expect(client).toContain('const shout0$shout = { value: shout0$value, content: shout0, last: true };');
    expect(client).not.toContain('= loud;');
  });

  it('reads the signals of the text, which the binding of the block follows', async () => {
    const { client } = await compileWith([fakeExtension], '@for (item of items(); track item) { @shout (item) { {loud} } }', { signals: ['items'] });

    expect(client).toMatch(/const for0__shout0\$shout = \{ value: for0__shout0\$value, content: for0__shout0, reads: _reads0,/);
  });
});
