import { describe, expect, it } from 'vitest';
import { compileWith } from '../../utils/compile-with/compile-with.utils';
import { fakeExtension } from '../fake-extension.constant';

describe('typeCheckShout', () => {
  it('requires a string, the expression mapped onto the template, and declares loud in the content only', async () => {
    const { typescript, diagnostics } = await compileWith([fakeExtension], '@shout (name()) { {loud} } @other { x }', { signals: ['name'] });

    expect(diagnostics).toEqual([]);
    expect(typescript).toBe([
      'function typeCheck() {',
      '  const __shout0: string = root.name();',
      '  {',
      '    let loud!: string;',
      '    loud;',
      '  }',
      '  {',
      '  }',
      '}'
    ].join('\n'));
  });

  it('rejects a second text, on it', async () => {
    const { diagnostics } = await compileWith([fakeExtension], '@shout (a, b) { }');

    expect(diagnostics).toEqual([expect.objectContaining({ message: expect.stringContaining('@shout takes one text between parentheses: write @shout (name) { … }'), span: { start: 11, end: 12 } })]);
  });
});
