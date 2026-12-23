import { describe, expect, it } from 'vitest';
import { findBase, normalizeBases } from './bases.utils';

describe('normalizeBases()', () => {
  it('writes each base as the path of an URL, with a slash at both ends, the longest first', () => {
    expect([...normalizeBases({ en: '/', it: 'it', gb: '//en/gb', ja: '/日本/', odd: '/a?b#c' })]).toEqual([
      ['ja', '/%E6%97%A5%E6%9C%AC/'], ['odd', '/a%3Fb%23c/'], ['gb', '/en/gb/'], ['it', '/it/'], ['en', '/']
    ]);
  });

  it('refuses no base, and the same one twice', () => {
    expect(() => normalizeBases({})).toThrow(new TypeError('@xaendar/router: withBases() needs the base of one variant of the application at least'));
    expect(() => normalizeBases({ en: '/en', gb: 'en/' })).toThrow('withBases() is given the base /en/ twice, for "en" and "gb"');
  });
});

describe('findBase()', () => {
  const bases = normalizeBases({ constructor: '/', en: '/en/', gb: '/en/gb/' });

  it('finds the longest base holding a path, with or without its last slash', () => {
    expect(findBase(bases, '/en/gb/users')).toEqual(['gb', '/en/gb/']);
    expect(findBase(bases, '/en/gb')).toEqual(['gb', '/en/gb/']);
    expect(findBase(bases, '/en/gbx')).toEqual(['en', '/en/']);
    expect(findBase(bases, '/english')).toEqual(['constructor', '/']);
  });

  it('finds none for a path out of them, a name of Object.prototype being no key', () => {
    const some = normalizeBases({ en: '/en/' });
    expect(findBase(some, '/english')).toBeUndefined();
    expect(some.get('constructor')).toBeUndefined();
  });
});
