import { describe, expect, it } from 'vitest';
import { getExtension, isFileExtension } from './content-type.util';

describe('getExtension()', () => {
  it.each([
    ['/assets/main.js', '.js'],
    ['/logo%2ESVG', '.svg'],
    ['/main.js/', '.js'],
    ['/users/john.doe', '.doe'],
    ['/100%.txt', '.txt'],
    ['/a.b/about', ''],
    ['/.js', ''],
    ['/', '']
  ])('reads from %s the extension "%s"', (pathname, extension) => {
    expect(getExtension(pathname)).toBe(extension);
  });
});

describe('isFileExtension()', () => {
  it('tells the files of a build from the pages', () => {
    expect(['.js', '.webmanifest', '.html', '.doe', '', 'constructor'].filter(isFileExtension)).toEqual(['.js', '.webmanifest']);
  });
});
