import { describe, expect, it } from 'vitest';
import { compileWith } from '../../utils/compile-with/compile-with.utils';
import { fakeExtension } from '../fake-extension.constant';

describe('typeCheckBang', () => {
  it('writes a comment, which reads nothing of the component', async () => {
    const { typescript, diagnostics } = await compileWith([fakeExtension], '@bang 3;');

    expect(diagnostics).toEqual([]);
    expect(typescript).toContain('// @bang 3');
  });

  it('rejects a count of zero, on the node', async () => {
    const { diagnostics } = await compileWith([fakeExtension], 'a @bang 0;');

    expect(diagnostics).toEqual([expect.objectContaining({ message: expect.stringContaining('@bang writes at least one mark: write @bang 1; or more'), span: { start: 2, end: 10 } })]);
  });
});
