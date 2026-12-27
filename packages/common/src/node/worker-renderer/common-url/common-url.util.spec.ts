import { describe, expect, it } from 'vitest';
import { getCommonUrl } from './common-url.util';

describe('getCommonUrl()', () => {
  it('resolves the package by its name, which an application installs and this repository does not', () => {
    expect(() => getCommonUrl()).toThrow('Cannot find package \'@xaendar/common\'');
  });
});
