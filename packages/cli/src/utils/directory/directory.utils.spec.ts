import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  mkdirSync: vi.fn()
}));

import { createDirectory } from './directory.utils';

beforeEach(() => {
  vi.resetAllMocks();
});

describe('createDirectory()', () => {
  it('creates the folder alone when its parent exists', () => {
    vi.mocked(existsSync).mockReturnValue(true);

    createDirectory(resolve('/projects/shop'));

    expect(vi.mocked(mkdirSync).mock.calls).toEqual([[resolve('/projects/shop')]]);
  });

  it('creates the missing parents first, one at a time, the closest to the root first, never recursively', () => {
    vi.mocked(existsSync).mockImplementation(path => path === resolve('/projects'));

    createDirectory(resolve('/projects/apps/shop/src'));

    expect(vi.mocked(mkdirSync).mock.calls).toEqual([[resolve('/projects/apps')], [resolve('/projects/apps/shop')], [resolve('/projects/apps/shop/src')]]);
  });

  it('stops at the root of a path none of whose parts exists, which the file system refuses to create', () => {
    const failure = Object.assign(new Error('ENOENT: no such file or directory, mkdir'), { code: 'ENOENT', syscall: 'mkdir' });
    vi.mocked(existsSync).mockReturnValue(false);
    vi.mocked(mkdirSync).mockImplementation(() => {
      throw failure;
    });

    expect(() => createDirectory(resolve('/projects/shop'))).toThrow(failure);
    expect(vi.mocked(mkdirSync).mock.calls).toEqual([[resolve('/')]]);
  });
});
