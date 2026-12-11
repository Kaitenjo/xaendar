import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { ImportPathToken } from '../../types/tokens/import-path-token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { lexImportPath } from './lex-import-path.state';

const context: LexerTransitionFunctionContext = { history: [], tokens: [] };

describe('lexImportPath', () => {
  it('reads a single-quoted import path', () => {
    const cursor = new LexerCursor('  from \'./path\'');
    expect(lexImportPath(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.IMPORT_PATH, parts: ['./path'], pathSpan: { start: 8, end: 14 } }]
    });
  });

  it('reads a double-quoted import path', () => {
    const cursor = new LexerCursor('from "./path"');
    expect(lexImportPath(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.IMPORT_PATH, parts: ['./path'], pathSpan: { start: 6, end: 12 } }]
    });
  });

  it.each([
    ['right after the path', 'from \'./path\';\n<p />'],
    ['after spaces and tabs', 'from "./path" \t;\n<p />']
  ])('consumes the semicolon closing the statement %s, which is not a text of the template', (_description, input) => {
    const cursor = new LexerCursor(input);
    expect(lexImportPath(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.IMPORT_PATH, parts: ['./path'], pathSpan: { start: 6, end: 12 } }]
    });
    expect(cursor.peek()).toBe('\n'.charCodeAt(0));
  });

  it('leaves a semicolon on another line to the template', () => {
    const cursor = new LexerCursor('from \'./path\'\n;');
    lexImportPath(cursor, context);
    expect(cursor.peek()).toBe('\n'.charCodeAt(0));
  });

  it.each([
    ['an escaped quote', 'from \'./o\\\'brien\';', './o\'brien', './o\\\'brien'],
    ['an escaped double quote', 'from "./a\\"b"', './a"b', './a\\"b'],
    ['an escaped backslash before the closing quote', 'from \'./a\\\\\'', './a\\', './a\\\\']
  ])('reads a path holding %s as JavaScript reads the string, ending at the quote not escaped', (_description, input, path, written) => {
    const { tokens } = lexImportPath(new LexerCursor(input), context);

    expect(tokens).toEqual([{ type: TokenType.IMPORT_PATH, parts: [path], pathSpan: { start: 6, end: 6 + written.length } }]);
    expect(input.slice(6, 6 + written.length)).toBe(written);
  });

  it.each([
    ['the other quote, a character of the path as any other', 'from "./it\'s"', './it\'s', '"'],
    ['the other quote in a single-quoted path', 'from \'./a"b\';', './a"b', '\''],
    ['nothing', 'from \'\'', '', '\''],
    ['what opens a comment, which is not one in a path', 'from \'./<!--a-->\'', './<!--a-->', '\'']
  ])('tells where a path holding %s is written, between its quotes', (_description, input, path, quote) => {
    const { tokens } = lexImportPath(new LexerCursor(input), context);
    const [{ pathSpan }] = tokens as ImportPathToken[];

    expect(tokens).toMatchObject([{ parts: [path] }]);
    expect(input.slice(pathSpan.start, pathSpan.end)).toBe(path);
    expect([input[pathSpan.start - 1], input[pathSpan.end]]).toEqual([quote, quote]);
  });

  it.each([
    ['before the from keyword', ' <!-- from \'./no\' --> from \'./path\';'],
    ['after the from keyword', ' from <!-- \'./no\' --> \'./path\';'],
    ['on both sides of the from keyword, on several lines', '\n<!-- a -->\nfrom\n<!-- b -->\n\'./path\';']
  ])('tells where the path is written after a comment %s, which it passes over', (_description, input) => {
    const { tokens } = lexImportPath(new LexerCursor(input), context);
    const start = input.lastIndexOf('./path');

    expect(tokens).toEqual([{ type: TokenType.IMPORT_PATH, parts: ['./path'], pathSpan: { start, end: start + 6 } }]);
  });

  it('throws for a path broken by a line break, which a string of JavaScript cannot hold', () => {
    expect(() => lexImportPath(new LexerCursor('from \'./a\n<p>x</p>'), context)).toThrow('The path of an @import ends on its line: close its quote before the line break');
  });

  it('throws when the from keyword is missing', () => {
    const cursor = new LexerCursor(' nofrom');
    expect(() => lexImportPath(cursor, context)).toThrow('Expected \'from\' keyword after import list');
  });

  it('throws when the path is not wrapped in quotes', () => {
    const cursor = new LexerCursor('from x');
    expect(() => lexImportPath(cursor, context)).toThrow('Import statement must start with \' or ".\nFound character x');
  });
});
