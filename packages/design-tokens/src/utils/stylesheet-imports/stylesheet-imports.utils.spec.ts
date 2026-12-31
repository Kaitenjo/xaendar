import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../internals/src/testing/time-growth.testing';
import { createTemporaryProject } from '../../testing/temporary-project.testing';
import { resolveStylesheet } from './stylesheet-imports.utils';

describe('resolveStylesheet()', () => {
  it('finds a stylesheet as Vite, Sass and Less do', () => {
    const dir = createTemporaryProject({
      'src/a.css': '',
      'src/_partial.scss': '',
      'src/folder/_index.scss': '',
      'node_modules/@acme/ui/package.json': '{ "name": "@acme/ui", "exports": { "./tokens.css": "./dist/t.css" } }',
      'node_modules/@acme/ui/dist/t.css': '',
      'node_modules/@acme/ui/scss/theme.scss': ''
    });
    const find = (path: string): string | undefined => resolveStylesheet(path, `${dir}/src/main.ts`)?.slice(dir.length + 1);

    expect(['./a.css', 'a.css?inline', './partial', 'folder', '@acme/ui/tokens.css', '~@acme/ui/scss/theme'].map(find)).toEqual([
      'src/a.css', 'src/a.css', 'src/_partial.scss', 'src/folder/_index.scss', 'node_modules/@acme/ui/dist/t.css', 'node_modules/@acme/ui/scss/theme.scss'
    ]);
    expect(['./none.css', '/none.css', '?inline', 'sass:math', 'https://a.it/b.css', '@none/none.css', 'util', `${'a'.repeat(300)}.css`, 'a/b;\nc { content: '].map(find)).toEqual(new Array(9).fill(undefined));
  });

  /**
   * Finds what a file imports from the package `@acme/ui`, which holds a stylesheet of each language and a script.
   *
   * @param manifest - The `package.json` of the package.
   * @param path - The path imported.
   * @param from - The file importing it.
   * @returns The path of the stylesheet in the package.
   */
  function findInPackage(manifest: unknown, path = '@acme/ui', from = 'src/a.css'): string | undefined {
    const dir = createTemporaryProject({
      'node_modules/@acme/ui/package.json': JSON.stringify(manifest),
      ...Object.fromEntries(['index.js', 'dist/t.css', 'dist/t.scss', 'dist/t.less', 'dist/more/t.css'].map(file => [`node_modules/@acme/ui/${file}`, '']))
    });
    return resolveStylesheet(path, `${dir}/${from}`)?.slice(`${dir}/node_modules/@acme/ui/`.length);
  }

  it('reads a path of many question marks in a time growing with their number', () => {
    const resolve = (length: number): string | undefined => resolveStylesheet(`./a${'?'.repeat(length)}\n`, '/none/a.css');

    expect(resolve(100_000)).toBeUndefined();
    expect(isLinear(resolve, 12_500)).toBe(true);
  });

  it('finds the stylesheet the exports of a package give under a condition of the tools of the stylesheets', () => {
    const conditions = { types: './index.d.ts', import: './index.js', style: './dist/t.css', sass: './dist/t.scss', less: { default: './dist/t' } };

    expect(['src/a.css', 'src/a.ts', 'src/a.scss', 'src/a.sass'].map(from => findInPackage({ exports: { '.': conditions } }, '@acme/ui', from))).toEqual(['dist/t.css', 'dist/t.css', 'dist/t.scss', 'dist/t.scss']);
    expect(findInPackage({ exports: conditions })).toBe('dist/t.css');
    expect(findInPackage({ exports: { less: './dist/t.less' } }, '@acme/ui', 'src/a.vue')).toBe('dist/t.less');
    expect(findInPackage({ exports: ['./none.css', './dist/t.css'] })).toBe('dist/t.css');
  });

  it('finds the stylesheet the exports of a package give for a path, exact or with a pattern, the longest one', () => {
    const exports = { './css': './dist/t.css', './*': './dist/*.css', './more/*.css': { style: './dist/more/*.css' }, './js': './index.js' };

    expect(['@acme/ui/css', '@acme/ui/t', '@acme/ui/more/t.css', '@acme/ui/js', '@acme/ui'].map(path => findInPackage({ exports }, path))).toEqual(['dist/t.css', 'dist/t.css', 'dist/more/t.css', undefined, undefined]);
    expect(findInPackage({ exports: './index.js' }, '@acme/ui/css')).toBeUndefined();
  });

  it('finds the stylesheet a field of the package gives, its main one too, and never a script', () => {
    expect(findInPackage({ main: 'index.js', style: 'dist/t.css', less: 'dist/t.less' })).toBe('dist/t.css');
    expect(findInPackage({ main: 'index.js', style: 'dist/t.css', less: 'dist/t.less' }, '@acme/ui', 'src/a.less')).toBe('dist/t.less');
    expect(findInPackage({ main: 'dist/t.css' })).toBe('dist/t.css');
    expect(findInPackage({ main: 'index.js' })).toBeUndefined();
    expect(findInPackage(null)).toBeUndefined();
  });

  it('asks Node for no package past a package.json larger than anyone writes, which it would read whole', () => {
    const files = { 'src/a.css': '', 'node_modules/ui/package.json': '{ "main": "t.css" }', 'node_modules/ui/t.css': '' };
    const find = (manifest: string) => {
      const dir = createTemporaryProject({ ...files, 'package.json': manifest });
      return resolveStylesheet('ui', `${dir}/src/a.css`)?.slice(dir.length);
    };

    expect(find('{}')).toBe('/node_modules/ui/t.css');
    expect(find(`{}${' '.repeat(10 * 1024 * 1024)}`)).toBeUndefined();
  });
});
