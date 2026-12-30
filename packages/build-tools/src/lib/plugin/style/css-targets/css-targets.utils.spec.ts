import { describe, expect, it } from 'vitest';
import { toCssTargets } from './css-targets.utils';

describe('toCssTargets()', () => {
  it('gives the oldest version of each browser of the targets', () => {
    expect(toCssTargets(['chrome111', 'safari16.4', 'ios16.4.1', 'chrome100', 'chrome120'])).toEqual({ chrome: 100 << 16, safari: 16 << 16 | 4 << 8, ios_saf: 16 << 16 | 4 << 8 });
    expect(toCssTargets('firefox114')).toEqual({ firefox: 114 << 16 });
  });

  it('reads an edition of ECMAScript as the first browsers running it', () => {
    expect(toCssTargets('es2022')).toEqual({ chrome: 94 << 16, edge: 94 << 16, safari: 16 << 16 | 4 << 8, ios_saf: 16 << 16 | 4 << 8, firefox: 93 << 16, opera: 80 << 16 });
    expect(toCssTargets(['es6', 'chrome90'])).toMatchObject({ chrome: 49 << 16 });
  });

  it('gives none when the targets name no browser', () => {
    expect([toCssTargets('esnext'), toCssTargets(false), toCssTargets(['node22', 'es2099'])]).toEqual([undefined, undefined, undefined]);
  });
});
