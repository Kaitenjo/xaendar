import { describe, expect, it } from 'vitest';
import { isStyle } from './style';

describe('isStyle()', () => {
  it.each([['css'], ['scss'], ['sass'], ['less']])('accepts %s', style => {
    expect(isStyle(style)).toBe(true);
  });

  it.each([['styl'], ['CSS'], ['']])('rejects "%s"', style => {
    expect(isStyle(style)).toBe(false);
  });
});
