import { describe, expect, it } from 'vitest';
import { referencesOf } from './source-files.utils';
import { loadExampleFiles } from './sources';

/**
 * The templates of the pages, keyed by path.
 */
const PAGES = import.meta.glob<string>('../../pages/**/*.html', { query: '?raw', import: 'default', eager: true });
/**
 * The examples the pages show.
 */
const EXAMPLES = [...new Set(Object.values(PAGES).flatMap(template =>
  Array.from(template.matchAll(/<docs-example\b[^>]*?\sname="([^"]+)"/g), ([, name]) => name)))];

describe('loadExampleFiles', () => {
  it('finds the examples of the pages', () => {
    expect(EXAMPLES.length).toBeGreaterThan(100);
  });

  it.each(EXAMPLES)('shows every file %s needs, where its imports look for it', async example => {
    const files = await loadExampleFiles(example);
    const names = files.map(({ name }) => new URL(name, `file:///examples/${example}/`).pathname);
    const missing = files.flatMap(({ code }, index) => referencesOf(names[index], code)
      .filter(path => !names.includes(path) && !names.includes(`${path}.ts`)));

    expect(files.length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it.each(EXAMPLES.filter(example => example.startsWith('tutorial/')))('shows only the files of %s', async example => {
    const files = await loadExampleFiles(example);
    expect(files.filter(({ name }) => name.startsWith('../'))).toEqual([]);
  });
});
