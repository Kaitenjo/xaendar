import { describe, expect, it } from 'vitest';
import { describeInvalidScopeName, DEV_SOURCE, isSameSource } from './scope.util';

describe('isSameSource', () => {
  it('tells two classes declaring the same file', () => {
    expect(isSameSource({ [DEV_SOURCE]: '/a.ts' }, { [DEV_SOURCE]: '/a.ts' })).toBe(true);
  });

  it('tells apart two classes of different files', () => {
    expect(isSameSource({ [DEV_SOURCE]: '/a.ts' }, { [DEV_SOURCE]: '/b.ts' })).toBe(false);
  });

  it('tells apart two classes declaring no file', () => {
    expect(isSameSource({}, {})).toBe(false);
  });
});

describe('describeInvalidScopeName', () => {
  it('accepts a letter followed by letters, digits, dashes and underscores', () => {
    expect(describeInvalidScopeName('legacy-v1_2')).toBeUndefined();
  });

  it.each(['', '1legacy', 'leg:acy', 'leg acy', '-legacy'])('rejects "%s"', name => {
    expect(describeInvalidScopeName(name)).toContain(`Scope name "${name}" is invalid`);
  });
});
