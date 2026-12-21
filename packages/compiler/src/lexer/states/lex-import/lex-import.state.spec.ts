import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { ImportToken } from '../../types/tokens/import-token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { lexImport } from './lex-import.state';

const context: LexerTransitionFunctionContext = { history: [], tokens: [] };

describe('lexImport', () => {
  it('reads a comma-separated list of import specifiers', () => {
    const cursor = new LexerCursor(' { A, B }');
    const result = lexImport(cursor, context);
    expect(result.state).toBe(LexerState.IMPORT_PATH);
    expect(result.tokens?.map(t => 'parts' in t ? t.parts : undefined)).toEqual([['A'], ['B']]);
    expect(result.tokens?.every(t => t.type === TokenType.IMPORT)).toBe(true);
  });

  it('marks the specifiers of an @import lazy, whatever the spaces around the modifier', () => {
    for (const source of [' lazy { A, B }', ' lazy{ A, B }', '   lazy   {A,B}']) {
      const result = lexImport(new LexerCursor(source), context);
      expect(result.tokens?.map(t => 'parts' in t ? t.parts : undefined)).toEqual([['A'], ['B']]);
      expect(result.tokens?.every(t => t.type === TokenType.IMPORT && t.lazy === true)).toBe(true);
    }
  });

  it('does not mark the specifiers of an @import that is not lazy', () => {
    const result = lexImport(new LexerCursor(' { A }'), context);
    expect(result.tokens?.some(t => 'lazy' in t)).toBe(false);
  });

  it('does not take a word starting with lazy for the modifier', () => {
    expect(() => lexImport(new LexerCursor(' lazyX { A }'), context)).toThrow('Expected { after @import');
  });

  it('throws when @import is not followed by {', () => {
    const cursor = new LexerCursor(' X');
    expect(() => lexImport(cursor, context)).toThrow('Expected { after @import');
  });

  it('preserves the spaces around the as keyword of aliased specifiers', () => {
    const cursor = new LexerCursor('{ A as B, * as ns, default   as D }');
    const result = lexImport(cursor, context);
    expect(result.tokens?.map(t => 'parts' in t ? t.parts : undefined)).toEqual([['A as B'], ['* as ns'], ['default as D']]);
  });

  it('writes a specifier with one space wherever it holds whitespace, a tab or a line break too, and none around it', () => {
    expect(specifiersOf('{\n  A\tas\r\n    B,\n\tC\n}').map(({ parts }) => parts)).toEqual([['A as B'], ['C']]);
  });

  it.each([
    ['one space', ' { Foo as Bar, Baz }'],
    ['several spaces', ' {   Foo  as  Bar  ,   Baz   }'],
    ['line breaks and tabs', ' {\n  Foo as\n    Bar,\n\tBaz\n}'],
    ['the lazy modifier, whose letters the names share', ' lazy { Foo as Bar, Baz }'],
    ['no space at all', '{Foo as Bar,Baz}'],
    ['comments', ' { <!-- a { --> Foo as <!-- b --> Bar <!-- c -->, <!-- d -->Baz }']
  ])('tells where each specifier is written, from its first character to its last one, with %s around it', (_name, source) => {
    const texts = specifiersOf(source).map(({ specifierSpan }) => source.slice(specifierSpan.start, specifierSpan.end));

    expect(texts.map(text => text.replace(/\s+|<!--.*?-->/g, ' ').replace(/ +/g, ' '))).toEqual(['Foo as Bar', 'Baz']);
    expect(texts.map(text => [text.startsWith('Foo') || text.startsWith('Baz'), text.endsWith('Bar') || text.endsWith('Baz')])).toEqual([[true, true], [true, true]]);
  });

  it('locates the name of @import lazy { a } on its a, not on the one of the modifier', () => {
    expect(specifiersOf(' lazy { a }').map(({ span, specifierSpan }) => [span, specifierSpan])).toEqual([[{ start: 0, end: 10 }, { start: 8, end: 9 }]]);
  });

  it('gives the specifier a trailing comma leaves an empty span, at the brace closing it', () => {
    expect(specifiersOf('{ A, }').map(({ parts, span, specifierSpan }) => [parts, span, specifierSpan])).toEqual([
      [['A'], { start: 0, end: 3 }, { start: 2, end: 3 }],
      [[''], { start: 4, end: 5 }, { start: 5, end: 5 }]
    ]);
  });
});

/**
 * Lexes the specifiers of a statement, from what follows `@import`.
 */
function specifiersOf(source: string): ImportToken[] {
  return lexImport(new LexerCursor(source), context).tokens as ImportToken[];
}
