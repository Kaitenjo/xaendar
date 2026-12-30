import { describe, expect, it } from 'vitest';
import { describeUnlistedExtensions } from './unlisted-extensions.utils';

describe('describeUnlistedExtensions()', () => {
  it('says nothing without a package to tell', () => {
    expect(describeUnlistedExtensions([])).toBeUndefined();
  });

  it('names the packages and what to write to load their extensions', () => {
    expect(describeUnlistedExtensions(['@acme/shout'])).toBe('@acme/shout provides a compiler extension that is not loaded, since an extension runs code while the project is built: list it in compilerExtensions of xaendar.json if the templates of the project need it, "compilerExtensions": ["@acme/shout"]');
    expect(describeUnlistedExtensions(['@acme/shout', 'icons'])).toBe('@acme/shout, icons provide compiler extensions that are not loaded, since an extension runs code while the project is built: list them in compilerExtensions of xaendar.json if the templates of the project need them, "compilerExtensions": ["@acme/shout","icons"]');
  });
});
