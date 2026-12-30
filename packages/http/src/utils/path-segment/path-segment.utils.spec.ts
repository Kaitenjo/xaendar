import { describe, expect, it } from 'vitest';
import { pathSegment } from './path-segment.utils';

describe('pathSegment', () => {
  it.each([
    ['7', '7'],
    [7, '7'],
    ['../admin', '..%2Fadmin'],
    ['a?b#c', 'a%3Fb%23c'],
    ['%2e%2e', '%252e%252e'],
    ['...', '...'],
    [' ', '%20']
  ])('keeps %j in one segment', (value, segment) => {
    expect(pathSegment(value)).toBe(segment);
    expect(new URL(`api/users/${pathSegment(value)}/profile`, 'https://shop.example/').pathname).toBe(`/api/users/${segment}/profile`);
  });

  it.each(['', '.', '..'])('refuses "%s", which would lead the URL to another address', value => {
    expect(() => pathSegment(value)).toThrow(new TypeError(`pathSegment(): "${value}" is not a segment of a path, whose URL would lead to another address`));
  });
});
