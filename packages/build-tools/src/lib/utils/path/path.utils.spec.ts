import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, existsSync: vi.fn(fs.existsSync) };
});

import { resolvePosixPath, toPosixPath, toRealPath } from './path.utils';

describe('toPosixPath()', () => {
  it('converts every backslash separator to a forward slash, preserving the drive letter', () => {
    expect(toPosixPath('C:\\src\\foo\\foo.xd.component.ts')).toBe('C:/src/foo/foo.xd.component.ts');
  });

  it('leaves a posix path unchanged', () => {
    expect(toPosixPath('C:/src/foo/foo.xd.component.ts')).toBe('C:/src/foo/foo.xd.component.ts');
    expect(toPosixPath('/src/foo/foo.xd.component.ts')).toBe('/src/foo/foo.xd.component.ts');
  });

  it('converts mixed separators', () => {
    expect(toPosixPath('C:/src\\foo/bar\\baz.ts')).toBe('C:/src/foo/bar/baz.ts');
  });
});

describe('resolvePosixPath()', () => {
  it('resolves the segments like node:path resolve, returning a posix path', () => {
    const result = resolvePosixPath('/src/foo', '../bar/./bar.xd.component.html');

    expect(result).toBe(toPosixPath(resolve('/src/foo', '../bar/./bar.xd.component.html')));
    expect(result).not.toContain('\\');
  });

  it('returns a posix path when a segment contains backslash separators', () => {
    expect(resolvePosixPath('/src\\foo', '.\\foo.css')).not.toContain('\\');
  });
});

describe('toRealPath()', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
      dir = undefined;
    }
  });

  it('follows the links of a path, as Vite names the modules it reads, keeping the part not written yet after the real folder holding it', () => {
    dir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-real-path-`));
    mkdirSync(`${dir}/libraries/real-ui/src`, { recursive: true });
    symlinkSync(`${dir}/libraries/real-ui`, `${dir}/libraries/ui`, 'junction');
    const real = toPosixPath(realpathSync.native(`${dir}/libraries/real-ui`));

    expect(toRealPath(`${dir}/libraries/ui`)).toBe(real);
    expect(toRealPath(`${dir}/libraries/ui/src`)).toBe(`${real}/src`);
    expect(toRealPath(`${dir}/libraries/ui/dist/ui`)).toBe(`${real}/dist/ui`);
    expect(toRealPath(`${dir}/libraries/real-ui`)).toBe(real);
  });

  it('keeps a path none of whose folders exists as it is', () => {
    vi.mocked(existsSync).mockReturnValue(false);

    expect(toRealPath('/ws/dist/ui')).toBe('/ws/dist/ui');
    vi.mocked(existsSync).mockRestore();
  });
});
