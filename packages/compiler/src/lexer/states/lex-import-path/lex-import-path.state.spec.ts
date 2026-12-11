import { describe, expect, it } from 'vitest';
import { endOfFile, LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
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
    ['a Unicode escape', 'from \'./\\u0061\'', './a'],
    ['a Unicode escape written in upper case', 'from \'./\\u00C8\'', './\u00C8'],
    ['a Unicode escape of a code point between braces', 'from \'./\\u{1F600}\'', './\u{1F600}'],
    ['a Unicode escape of a code point starting with zeros', 'from \'./\\u{000061}\'', './a'],
    ['a hexadecimal escape', 'from \'./\\x41\'', './A'],
    ['the escape of a tab', 'from \'./a\\tb\'', './a\tb'],
    ['the escapes of the other control characters', 'from "\\b\\f\\n\\r\\v"', '\b\f\n\r\v'],
    ['the escape of the null character, before no digit', 'from \'./a\\0b\'', './a\0b'],
    ['the escape of a character escaping nothing, which stands for itself', 'from \'./\\a\\U\\X\'', './aUX']
  ])('reads a path holding %s as JavaScript reads the string, the whole escape', (_description, input, path) => {
    expect(lexImportPath(new LexerCursor(input), context).tokens).toMatchObject([{ parts: [path] }]);
  });

  it.each([
    ['a line feed', '\n'],
    ['a carriage return', '\r'],
    ['a carriage return and a line feed, one line break', '\r\n'],
    ['a line separator', '\u2028'],
    ['a paragraph separator', '\u2029']
  ])('reads a line continuation before %s as nothing, as JavaScript does', (_description, lineBreak) => {
    const input = `from './a\\${lineBreak}b';`;

    expect(lexImportPath(new LexerCursor(input), context).tokens).toEqual([{ type: TokenType.IMPORT_PATH, parts: ['./ab'], pathSpan: { start: 6, end: input.length - 2 } }]);
  });

  it.each([
    ['a legacy octal escape', '\\1'],
    ['a legacy octal escape starting with 0', '\\01'],
    ['the escape of 8, no octal digit', '\\8'],
    ['a hexadecimal escape with one digit', '\\x4g'],
    ['a Unicode escape with three digits', '\\u004g'],
    ['a Unicode escape without digits between its braces', '\\u{}'],
    ['a Unicode escape of a code point past the last one', '\\u{110000}']
  ])('throws for a path holding %s, which a module rejects', (_description, escape) => {
    expect(() => lexImportPath(new LexerCursor(`from './${escape}'`), context)).toThrow('The path of an @import holds an escape a module rejects: write \\x with two hexadecimal digits, \\u with four or a code point between braces, and no octal escape but \\0 before no other digit');
  });

  it.each([
    ['after the backslash', 'from \'./a\\'],
    ['in the digits of a Unicode escape', 'from \'./\\u00'],
    ['between the braces of a Unicode escape', 'from \'./\\u{61'],
    ['after the carriage return of a line continuation', 'from \'./a\\\r']
  ])('stops at the end of the input %s, as it does in the rest of the path', (_description, input) => {
    expect(() => lexImportPath(new LexerCursor(input), context)).toThrow(expect.objectContaining({ cause: endOfFile }));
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
