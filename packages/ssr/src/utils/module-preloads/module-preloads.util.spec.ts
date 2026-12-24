import { describe, expect, it } from 'vitest';
import { addModulePreloads } from './module-preloads.util';

describe('addModulePreloads', () => {
  it('adds the modules after the links of the page', () => {
    expect(addModulePreloads([{ rel: 'canonical', href: '/a.js' }], new Set(['/a.js', '/b.js']))).toEqual([
      { rel: 'canonical', href: '/a.js' },
      { rel: 'modulepreload', href: '/a.js' },
      { rel: 'modulepreload', href: '/b.js' }
    ]);
    expect(addModulePreloads(undefined, new Set(['/a.js']))).toEqual([{ rel: 'modulepreload', href: '/a.js' }]);
  });

  it('gives the links of the page back when there is nothing to add', () => {
    const links = [{ rel: 'modulepreload', href: '/a.js', fetchpriority: 'high' }];

    expect(addModulePreloads(links, new Set(['/a.js']))).toBe(links);
    expect(addModulePreloads(undefined, new Set())).toBeUndefined();
  });
});
