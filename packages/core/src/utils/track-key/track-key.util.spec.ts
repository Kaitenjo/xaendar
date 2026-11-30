import { describe, expect, it } from 'vitest';
import { _encodeTrackKey } from './track-key.util';

describe('_encodeTrackKey()', () => {
  it('encodes a number and a string as distinct keys', () => {
    expect(_encodeTrackKey(1)).toBe('n1');
    expect(_encodeTrackKey('1')).toBe('s1');
  });

  it('encodes a string as a URI component, which never ends a comment', () => {
    expect(_encodeTrackKey('a b-->c')).toBe('sa%20b--%3Ec');
  });

  it('encodes a string holding a lone surrogate, which a URI component cannot hold', () => {
    expect(_encodeTrackKey('a\uD800')).toBe('sa%EF%BF%BD');
  });

  it.each([
    ['an object, the item itself without track', {}],
    ['undefined, a missing property', undefined],
    ['null', null],
    ['a boolean', true],
    ['a symbol', Symbol('key')]
  ])('encodes %s as a key the server and the browser match by its position, as its value cannot be written', (_description, key) => {
    expect(_encodeTrackKey(key)).toBe('o');
  });
});
