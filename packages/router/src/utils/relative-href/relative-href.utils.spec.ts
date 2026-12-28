import { describe, expect, it } from 'vitest';
import { relativeHref } from './relative-href.utils';

describe('relativeHref()', () => {
  it('writes the path, the query and the fragment', () => {
    expect(relativeHref(new URL('https://app.example/users/1?tab=posts#top'))).toBe('/users/1?tab=posts#top');
  });

  it('writes a path starting with // so that it names the same page, never another host', () => {
    const url = new URL('https://app.example//evil.example/x?page=2');

    expect(relativeHref(url)).toBe('/.//evil.example/x?page=2');
    expect(new URL(relativeHref(url), 'https://app.example/other').href).toBe(url.href);
  });
});
