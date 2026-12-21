import { describe, expect, it } from 'vitest';
import { compileWith } from '../../utils/compile-with/compile-with.utils';
import { fakeExtension } from '../fake-extension.constant';

describe('generateBang', () => {
  it('calls the helper with the count, after importing it', async () => {
    const { client, diagnostics } = await compileWith([fakeExtension], '<p></p>@bang 3;');

    expect(diagnostics).toEqual([]);
    expect(client).toContain('import { _shout, _shoutBang } from \'@acme/fake/runtime\';');
    expect(client).toContain('_shoutBang(root, context, 3, null);');
  });
});
