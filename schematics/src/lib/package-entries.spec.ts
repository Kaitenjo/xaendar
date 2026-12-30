import { describe, expect, it } from 'vitest';
import { listEntries, listFiles } from './package-entries.ts';

const PACKAGE = {
  name: '@xaendar/core',
  main: './dist/core.js',
  types: './dist/core.d.ts',
  bin: { xd: 'dist/cli.js' },
  exports: {
    '.': { import: { types: './dist/core.d.ts', default: './dist/core.js' } },
    './testing': { types: './testing/index.d.ts', default: './testing/index.js' },
    './styles.css': './styles.css',
    './preset': './dist/preset.js',
    './directives/*': './directives/*.js'
  },
  imports: { '#server': { browser: './dist/flags/server.browser.js', default: './dist/flags/server.js' } },
  xaendar: { compilerExtension: './dist/compiler.js' }
};

describe('package entries', () => {
  it('lists each file the package.json names once, not the wildcards', () => {
    expect(listFiles(PACKAGE)).toEqual([
      './dist/core.d.ts', './dist/core.js', './testing/index.d.ts', './testing/index.js', './styles.css', './dist/preset.js',
      './dist/flags/server.browser.js', './dist/flags/server.js', 'dist/cli.js', './dist/compiler.js'
    ]);
  });

  it('lists the entries a module imports with their types', () => {
    expect(listEntries(PACKAGE)).toEqual(['@xaendar/core', '@xaendar/core/testing']);
    expect(listEntries({ name: '@xaendar/cli' })).toEqual([]);
  });
});
