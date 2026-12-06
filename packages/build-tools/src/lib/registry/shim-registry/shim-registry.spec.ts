import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/language-core', () => ({
  removeVirtualFile: vi.fn()
}));

import { removeVirtualFile } from '@xaendar/language-core';
import { registerShim, removeShims } from './shim-registry';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('shim registry', () => {
  it('removes every shim of the components of a file, once', () => {
    registerShim('/src/pair.ts', '/src/pair.ts.First.__typecheck__.ts');
    registerShim('/src/pair.ts', '/src/pair.ts.Second.__typecheck__.ts');
    registerShim('/src/other.ts', '/src/other.ts.Other.__typecheck__.ts');

    removeShims('/src/pair.ts');
    removeShims('/src/pair.ts');

    expect(vi.mocked(removeVirtualFile).mock.calls).toEqual([['/src/pair.ts.First.__typecheck__.ts'], ['/src/pair.ts.Second.__typecheck__.ts']]);
  });

  it('removes nothing for a file without shims', () => {
    removeShims('/src/none.ts');

    expect(removeVirtualFile).not.toHaveBeenCalled();
  });
});
