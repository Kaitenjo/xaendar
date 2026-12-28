import { describe, expect, it } from 'vitest';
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
    expect(['./none.css', '/none.css', 'sass:math', 'https://a.it/b.css', '@none/none.css', 'util'].map(find)).toEqual(new Array(6).fill(undefined));
  });
});
