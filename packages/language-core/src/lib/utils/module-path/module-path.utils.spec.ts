import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { removeDocumentOverlay, setDocumentOverlay } from '../../language-service/language-service';
import { loadTsConfig } from '../compiler-options/compiler-options.utils';
import { resolvePosixPath } from '../path/path.utils';
import { resolveModule, resolveModulePath, toModulePath } from './module-path.utils';

vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs')>(),
  statSync: vi.fn()
}));

/**
 * Makes the given paths files, and any other path nothing.
 */
const files = (...paths: string[]) => vi.mocked(statSync).mockImplementation((path => (paths.includes(path as string) ? { isFile: () => true } : undefined)) as typeof statSync);

describe('resolveModulePath()', () => {
  const resolvedPath = resolvePosixPath('/src', './button');

  it('returns the resolved path unchanged when it already exists as-is', () => {
    files(resolvedPath);

    expect(resolveModulePath('/src', './button')).toBe(resolvedPath);
  });

  it('appends a .ts extension when the bare path does not exist but the .ts file does', () => {
    files(`${resolvedPath}.ts`);

    expect(resolveModulePath('/src', './button')).toBe(`${resolvedPath}.ts`);
  });

  it('appends /index.ts when the path is a directory containing an index file', () => {
    files(`${resolvedPath}/index.ts`);

    expect(resolveModulePath('/src', './button')).toBe(`${resolvedPath}/index.ts`);
  });

  it('skips the directory itself for its index file', () => {
    vi.mocked(statSync).mockImplementation((path => (path === resolvedPath ? { isFile: () => false } : path === `${resolvedPath}/index.ts` ? { isFile: () => true } : undefined)) as typeof statSync);

    expect(resolveModulePath('/src', './button')).toBe(`${resolvedPath}/index.ts`);
    expect(statSync).toHaveBeenCalledWith(resolvedPath, { throwIfNoEntry: false });
  });

  it('finds a file open in the editor that is no longer on disk', () => {
    files();
    setDocumentOverlay(`${resolvedPath}.ts`, 'export class Button {}');

    expect(resolveModulePath('/src', './button')).toBe(`${resolvedPath}.ts`);

    removeDocumentOverlay(`${resolvedPath}.ts`);
    expect(resolveModulePath('/src', './button')).toBeUndefined();
  });

  it('returns undefined when no candidate path exists', () => {
    files();

    expect(resolveModulePath('/src', './button')).toBeUndefined();
  });

  it('returns a posix path, matching the owner file keys of the metadata registry', () => {
    files(resolvedPath);

    expect(resolveModulePath('/src', './button')).not.toContain('\\');
  });
});

describe('resolveModule()', () => {
  let root: string;

  /**
   * Writes a file of the project, creating its directories.
   */
  const write = (path: string, content: string) => {
    const fileName = join(root, path);
    mkdirSync(dirname(fileName), { recursive: true });
    writeFileSync(fileName, content);
  };

  beforeAll(() => {
    // The real path, which TypeScript resolves the files of the packages to: the temporary directory can be reached through a short name or a symlink
    root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xd-module-path-')));
    write('tsconfig.json', JSON.stringify({
      compilerOptions: { module: 'ESNext', moduleResolution: 'bundler', paths: { '@lib/*': ['./src/lib/*'], '@acme/kit': ['./dist/kit/public-api.d.ts'] } },
      include: ['src/**/*.ts']
    }));
    write('src/lib/format.ts', 'export const format = (value: number) => `${value}`;');
    write('src/lib/esm.mts', 'export {};');
    write('src/lib/common.cts', 'export {};');
    write('src/lib/view.tsx', 'export {};');
    write('src/lib/declared.d.ts', 'export {};');
    write('dist/kit/public-api.d.ts', 'export declare const format: (value: number) => string;');
    write('node_modules/@scope/pkg/package.json', JSON.stringify({
      name: '@scope/pkg',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } }
    }));
    write('node_modules/@scope/pkg/dist/index.d.ts', 'export declare const LIMIT: number;');
    write('node_modules/@scope/pkg/dist/index.js', 'export const LIMIT = 5;');
    write('node_modules/@scope/pkg/dist/source.ts', 'export {};');
  });

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('resolves a relative path to a file of the project', () => {
    files(resolvePosixPath('/src', './button'));

    expect(resolveModule('/src', './button')).toEqual({ fileName: resolvePosixPath('/src', './button'), external: false });
  });

  it('returns undefined for a relative path leading to no file', () => {
    files();

    expect(resolveModule('/src', './button')).toBeUndefined();
  });

  it.each([
    ['./esm.mjs', 'src/lib/esm.mts'],
    ['./common.cjs', 'src/lib/common.cts'],
    ['./format.js', 'src/lib/format.ts'],
    ['./view', 'src/lib/view.tsx']
  ])('resolves %s to %s, as the TypeScript files of the project do', (path, fileName) => {
    files();

    expect(resolveModule(join(root, 'src/lib'), path)).toEqual({ fileName: resolvePosixPath(root, fileName), external: false });
  });

  it('returns undefined for a relative path leading to declarations alone, which hold no code to import', () => {
    files();

    expect(resolveModule(join(root, 'src/lib'), './declared')).toBeUndefined();
  });

  it('tells no module reached by a relative path external, not even inside a package', () => {
    files();

    expect(resolveModule(join(root, 'node_modules/@scope/pkg/dist'), './source.js')).toEqual({ fileName: resolvePosixPath(root, 'node_modules/@scope/pkg/dist/source.ts'), external: false });
  });

  it('resolves the name of a package to its declarations, through the exports of its package.json', () => {
    expect(resolveModule(join(root, 'src/pages'), '@scope/pkg')).toEqual({
      fileName: resolvePosixPath(root, 'node_modules/@scope/pkg/dist/index.d.ts'),
      external: true
    });
  });

  it('resolves an alias of the project to its source file, with the options of the project', () => {
    const { options } = loadTsConfig(root);

    expect(resolveModule(join(root, 'src/pages'), '@lib/format', options)).toEqual({
      fileName: resolvePosixPath(root, 'src/lib/format.ts'),
      external: false
    });
  });

  it('tells external the declarations a path of the options leads to, as the ones of a library of the workspace already built', () => {
    const { options } = loadTsConfig(root);

    expect(resolveModule(join(root, 'src/pages'), '@acme/kit', options)).toEqual({
      fileName: resolvePosixPath(root, 'dist/kit/public-api.d.ts'),
      external: true
    });
  });

  it('returns undefined for a package that is not installed, and for an alias the options do not declare', () => {
    expect(resolveModule(join(root, 'src/pages'), '@scope/missing')).toBeUndefined();
    expect(resolveModule(join(root, 'src/pages'), '@lib/format')).toBeUndefined();
  });
});

describe('toModulePath()', () => {
  it.each([
    ['a file of the same directory', '/src', '/src/button.ts', './button'],
    ['a file of a subdirectory', '/src', '/src/ui/button.ts', './ui/button'],
    ['a file of a parent directory', '/src/pages', '/src/ui/button.ts', '../ui/button'],
    ['paths written with backslashes and another drive case', 'C:\\src\\pages', 'c:/src/ui/button.ts', '../ui/button'],
    ['an index', '/src', '/src/ui/index.ts', './ui/index'],
    ['a file of a directory whose name starts with a dot', '/src', '/src/.shared/button.ts', './.shared/button'],
    ['a file whose name starts with two dots', '/src', '/src/..button.ts', './..button']
  ])('writes the path of %s', (_name, baseDir, fileName, expected) => {
    expect(toModulePath(baseDir, fileName)).toBe(expected);
  });
});
