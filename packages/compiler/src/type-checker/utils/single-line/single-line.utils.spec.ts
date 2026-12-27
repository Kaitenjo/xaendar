import { describe, expect, it } from 'vitest';
import { toSingleLine } from './single-line.utils';

describe('toSingleLine', () => {
  it.each([
    ['a statement on one line, as it is', 'f(a /* b */);', 'f(a /* b */);'],
    ['the line breaks', 'f(a\r\n  ?? b\u2028);', 'f(a    ?? b );'],
    ['a line comment, which would take in what follows', 'f(a // b\n, c);', 'f(a      , c);'],
    ['a block comment on several lines', 'f(a /* b\n */, c);', 'f(a         , c);'],
    ['a // in a string', 'f(\'//\',\nc);', 'f(\'//\', c);'],
    ['a template literal', 'f(`//\n${a}`);', 'f(`// ${a}`);'],
    ['a string continued on the next line', 'f(\'a\\\nb\');', 'f(\'a\\ b\');']
  ])('writes on one line, without changing its length, %s', (_name, text, expected) => {
    expect(toSingleLine(text)).toBe(expected);
    expect(expected).toHaveLength(text.length);
  });
});
