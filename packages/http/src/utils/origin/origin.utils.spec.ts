import { describe, expect, it } from 'vitest';
import { originOf } from './origin.utils';

describe('originOf', () => {
  it('gives the origin of an http: or https: URL', () => {
    expect(originOf('https://api.example.com/v1/', 'f()')).toBe('https://api.example.com');
    expect(originOf('http://localhost:3000', 'f()')).toBe('http://localhost:3000');
  });

  it.each(['/api', 'api.example.com', 'ftp://example.com', 'javascript:alert(1)'])('refuses %s', url => {
    expect(() => originOf(url, 'f()')).toThrow(new TypeError(`f(): "${url}" is not an http: or https: origin`));
  });
});
