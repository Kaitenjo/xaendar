import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  existsSync: vi.fn(),
  mkdirSync: vi.fn()
}));

import { createDirectory, isInside } from './directory.utils';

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

describe('isInside()', () => {
  it.each([
    ['the folder itself', 'dist', true],
    ['a file of the folder', 'dist/client/index.html', true],
    ['a name starting with two dots', 'dist/..cache/a.js', true],
    ['the parent of the folder', '.', false],
    ['a folder whose name starts as its own', 'dist-old', false],
    ['another folder', 'src/main.ts', false]
  ])('tells whether a path is in a folder: %s', (_case, path, inside) => {
    expect(isInside(resolve('/projects/shop', path), resolve('/projects/shop/dist'))).toBe(inside);
  });
});
