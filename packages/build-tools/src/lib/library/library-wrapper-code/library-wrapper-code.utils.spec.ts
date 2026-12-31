import { describe, expect, it } from 'vitest';
import { toAccess, toDocText, toKey, toVueName, writeDoc } from './library-wrapper-code.utils';

describe('toDocText()', () => {
  it('gives the description and the deprecation of a member', () => {
    expect(toDocText({})).toBe('');
    expect(toDocText({ description: 'The title.' })).toBe('The title.');
    expect(toDocText({ description: 'The title.', deprecated: true })).toBe('The title.\n\n@deprecated');
    expect(toDocText({ deprecated: 'Use heading.' })).toBe('@deprecated Use heading.');
  });
});

describe('writeDoc()', () => {
  it('writes a JSDoc on the lines before a member, nothing without a text', () => {
    expect(writeDoc('')).toBe('');
    expect(writeDoc('The title.')).toBe('/**\n * The title.\n */\n');
    expect(writeDoc('The title.\n\nLong.', '  ')).toBe('  /**\n   * The title.\n   *\n   * Long.\n   */\n');
  });

  it('never ends the comment inside the text', () => {
    expect(writeDoc('Matches a/*/b')).toBe('/**\n * Matches a/*\\/b\n */\n');
  });
});

describe('toVueName()', () => {
  it('writes a name as the templates of Vue read it, an attribute of ARIA as it is', () => {
    expect(['heading', 'hint-text', 'hint-valueChange', 'aria-label'].map(toVueName)).toEqual(['heading', 'hintText', 'hintValueChange', 'aria-label']);
  });
});

describe('toKey() and toAccess()', () => {
  it('quote a name that is not an identifier', () => {
    expect([toKey('heading'), toKey('aria-label')]).toEqual(['heading', '"aria-label"']);
    expect([toAccess('heading'), toAccess('aria-label')]).toEqual(['.heading', '["aria-label"]']);
  });
});
