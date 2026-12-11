import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { isConditionalBindingKeyword } from './conditional-binding.utils';

describe('isConditionalBindingKeyword', () => {
  it.each([
    '@if (cond()) { title="x" }',
    '@else if (cond()) { title="x" }',
    '@else { title="x" }',
    '@switch (mode()) { }',
    '@case (1) { title="x" }',
    '@default { title="x" }'
  ])('recognises %s', input => {
    expect(isConditionalBindingKeyword(new LexerCursor(input))).toBe(true);
  });

  it.each([
    ['a tab', '@if\t(cond()) { title="x" }'],
    ['a line break', '@else\n{ title="x" }'],
    ['a CR LF', '@case\r\n(1) { title="x" }'],
    ['a lone CR', '@default\r{ title="x" }']
  ])('recognises a keyword followed by %s, as the keyword of a block', (_description, input) => {
    expect(isConditionalBindingKeyword(new LexerCursor(input))).toBe(true);
  });

  it.each([
    ['a word starting with a keyword', '@iffy="x"'],
    ['a directive', '@@myDirective(display="block")'],
    ['a keyword declared outside of a tag only', '@for (item of items; track item) { }'],
    ['a keyword not followed by whitespace', '@if(cond()) { }'],
    ['a keyword followed by a form feed, which no block keyword takes', '@if\f(cond()) { }']
  ])('does not recognise %s', (_description, input) => {
    expect(isConditionalBindingKeyword(new LexerCursor(input))).toBe(false);
  });

  it('does not consume the keyword', () => {
    const cursor = new LexerCursor('@if (cond()) { }');
    isConditionalBindingKeyword(cursor);
    expect(cursor.peek()).toBe('@'.charCodeAt(0));
  });

  it('does not fail when the input ends before the longest keyword could', () => {
    expect(isConditionalBindingKeyword(new LexerCursor('@a'))).toBe(false);
  });
});
