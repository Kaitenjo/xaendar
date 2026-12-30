import type { Rolldown } from 'vite';
import { describe, expect, it } from 'vitest';
import { collectChunkFiles } from './chunk-files.utils';

describe('collectChunkFiles()', () => {
  it('collects a chunk and what it imports statically, once each, without the files outside of the build', () => {
    const bundle = {
      'a.js': { type: 'chunk', imports: ['b.js', 'https://cdn.example/lib.js'], dynamicImports: ['lazy.js'] },
      'b.js': { type: 'chunk', imports: ['a.js', 'c.js'] },
      'c.js': { type: 'chunk', imports: [] },
      'lazy.js': { type: 'chunk', imports: [] },
      'a.css': { type: 'asset' }
    } as unknown as Rolldown.OutputBundle;

    expect([...collectChunkFiles(bundle, 'a.js', new Set())]).toEqual(['a.js', 'b.js', 'c.js']);
    expect([...collectChunkFiles(bundle, 'a.js', new Set(['b.js']))]).toEqual(['b.js', 'a.js']);
    expect([...collectChunkFiles(bundle, 'a.css', new Set())]).toEqual([]);
  });
});
