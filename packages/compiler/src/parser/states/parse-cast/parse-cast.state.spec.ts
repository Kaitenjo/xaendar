import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { TokenType } from '../../../lexer/types/token-type.enum';
import { ParserCursor } from '../../models/parser-cursor/parser-cursor.model';
import { parseCast } from './parse-cast.state';

const cursorAt = (template: string, type: TokenType) => {
  const tokens = new Lexer(template).tokenize();
  const cursor = new ParserCursor(template, tokens);
  while (cursor.getCurrentToken().value.type !== type) {
    cursor.advance();
  }

  return cursor;
};

describe('parseCast', () => {
  it('parses the CAST token following the cursor, with the span of the type', () => {
    // The expression and the type hold `as` too, before and after the keyword
    const template = '{ alias as Alias<"as"> }';
    const cursor = cursorAt(template, TokenType.INTERPOLATION_EXPRESSION);

    expect(parseCast(cursor)).toEqual({ text: 'Alias<"as">', span: { start: 11, end: 22 } });
    expect(cursor.getCurrentToken().value.type).toBe(TokenType.CAST);
  });

  it.each(['string', 'const', 'unknown as Date', 'Map<string, { id: number }>', '(A | B)[]', 'string // why', 'typeof value'])('accepts the type %s', type => {
    expect(parseCast(cursorAt(`{ value as ${type}\n}`, TokenType.INTERPOLATION_EXPRESSION))?.text.trim()).toBe(type);
  });

  it.each([
    ['number + 1', { start: 11, end: 21 }],
    ['string === \'a\' ? \'x\' : \'y\'', { start: 11, end: 37 }],
    ['number, b', { start: 11, end: 20 }],
    ['number; b', { start: 11, end: 20 }]
  ])('rejects %s, holding more than a type, on the text after as', (type, cause) => {
    expect(() => parseCast(cursorAt(`{ count as ${type} }`, TokenType.INTERPOLATION_EXPRESSION))).toThrow(expect.objectContaining({ message: `'${type}' is not a type alone: a cast closes a whole interpolation or argument, so nothing follows its type. Cast inside a call (format(value as Date)) or compute the value in the class.`, cause }));
  });

  it('rejects a text that is not a type, where the error is', () => {
    expect(() => parseCast(cursorAt('{ a as number); alert(1); (0 }', TokenType.INTERPOLATION_EXPRESSION))).toThrow(expect.objectContaining({ message: '\'number); alert(1); (0\' is not a valid type: \',\' expected.', cause: { start: 13, end: 14 } }));
  });

  it('returns undefined, without advancing, when the next token is not a CAST', () => {
    const cursor = cursorAt('{ value }', TokenType.INTERPOLATION_EXPRESSION);

    expect(parseCast(cursor)).toBeUndefined();
    expect(cursor.getCurrentToken().value.type).toBe(TokenType.INTERPOLATION_EXPRESSION);
  });
});
