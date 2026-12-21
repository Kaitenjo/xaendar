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

  describe('nesting', () => {
    const TOO_DEEP = 'The expression nests more than 256 operations, calls, accesses or groups into one another: split it with @let, or move it into a member of the component';
    const parse = (type: string) => () => parseCast(cursorAt(`{ value as ${type} }`, TokenType.INTERPOLATION_EXPRESSION));

    it('rejects a type nesting more nodes than an expression may, which every stage reads recursively, on the node nested too deep', () => {
      const nest = (count: number): string => `${'('.repeat(count)}B${')'.repeat(count)}`;
      expect(parse(nest(253))).not.toThrow();

      // The cast of the value, then the groups of the type: the 256th is nested too deep
      const start = '{ value as '.length + 255;
      expect(parse(nest(300))).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start, end: start + 2 * 45 + 1 } }));
    });

    it('rejects casts chained more than an expression may nest, from the start of the type', () => {
      const type = `${'unknown as '.repeat(299)}B`;

      expect(parse(type)).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start: '{ value as '.length, end: '{ value as '.length + 'unknown as '.repeat(43).length + 'unknown'.length } }));
    });

    it('rejects as many casts as an expression may nest on the whole type, the value they cast nested too deep', () => {
      const type = `${'unknown as '.repeat(255)}B`;

      expect(parse(`${'unknown as '.repeat(254)}B`)).not.toThrow();
      expect(parse(type)).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start: '{ value as '.length, end: '{ value as '.length + type.length } }));
    });

    it('rejects a type exhausting the stack of the parser of TypeScript, on the whole type', () => {
      const type = `${'('.repeat(100000)}B${')'.repeat(100000)}`;

      expect(parse(type)).toThrow(expect.objectContaining({ message: TOO_DEEP, cause: { start: '{ value as '.length, end: '{ value as '.length + type.length } }));
    });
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
