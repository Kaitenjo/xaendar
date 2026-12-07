import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { lexInterpolation } from './lex-interpolation.state';

const BOUND_VALUE = 'The value of an attribute bound with { } is one expression, closed by \'"\' right after its \'}\': to join text and values, bind a template literal, e.g. title="{ `Hello ${name}` }"';

describe('lexInterpolation', () => {
  it('skips the spaces after {, trims the trailing ones, spans the token from the expression and restores the TEXT state', () => {
    const cursor = new LexerCursor('{   value }');
    const context: LexerTransitionFunctionContext = { history: [LexerState.TEXT], tokens: [] };
    expect(lexInterpolation(cursor, context)).toEqual({
      state: LexerState.TEXT,
      tokens: [{ type: TokenType.INTERPOLATION_EXPRESSION, parts: ['value'], span: { start: 4, end: 11 } }],
      popState: true
    });
  });

  it('emits no token for an empty interpolation in the text or in the body of a tag', () => {
    for (const state of [LexerState.TEXT, LexerState.TAG_BODY]) {
      const context: LexerTransitionFunctionContext = { history: [state], tokens: [] };
      expect(lexInterpolation(new LexerCursor('{  }'), context)).toEqual({ state, tokens: [], popState: true });
    }
  });

  it('keeps the token of an empty interpolation in an attribute', () => {
    const context: LexerTransitionFunctionContext = { history: [LexerState.ATTRIBUTE], tokens: [] };
    expect(lexInterpolation(new LexerCursor('{}"'), context).tokens).toHaveLength(1);
  });

  it('restores the TAG_BODY state', () => {
    const cursor = new LexerCursor('{value}');
    const context: LexerTransitionFunctionContext = { history: [LexerState.TAG_BODY], tokens: [] };
    expect(lexInterpolation(cursor, context).state).toBe(LexerState.TAG_BODY);
  });

  it('consumes the trailing double quote and restores TAG_BODY for an ATTRIBUTE interpolation', () => {
    const cursor = new LexerCursor('{value}"');
    const context: LexerTransitionFunctionContext = { history: [LexerState.ATTRIBUTE], tokens: [] };
    expect(lexInterpolation(cursor, context).state).toBe(LexerState.TAG_BODY);
  });

  it('restores CONDITIONAL_BINDING_BODY for an ATTRIBUTE interpolation nested in a conditional binding', () => {
    const cursor = new LexerCursor('{value}"');
    const context: LexerTransitionFunctionContext = { history: [LexerState.TAG_OPEN_NAME, LexerState.FLOW_CONTROL_BLOCK, LexerState.ATTRIBUTE], tokens: [] };
    expect(lexInterpolation(cursor, context).state).toBe(LexerState.CONDITIONAL_BINDING_BODY);
  });

  it('throws when an ATTRIBUTE interpolation is not followed by a double quote', () => {
    const cursor = new LexerCursor('{value}x');
    const context: LexerTransitionFunctionContext = { history: [LexerState.ATTRIBUTE], tokens: [] };
    expect(() => lexInterpolation(cursor, context)).toThrow(BOUND_VALUE);
  });

  it('throws for an unexpected previous state', () => {
    const cursor = new LexerCursor('{value}');
    const context: LexerTransitionFunctionContext = { history: [LexerState.EVENT], tokens: [] };
    expect(() => lexInterpolation(cursor, context)).toThrow('Unexpected state \'event\' after interpolation expression');
  });

  it('tracks nested braces to find the matching closing brace', () => {
    const cursor = new LexerCursor('{{nested}}');
    const context: LexerTransitionFunctionContext = { history: [LexerState.TEXT], tokens: [] };
    expect(lexInterpolation(cursor, context).tokens).toEqual([{ type: TokenType.INTERPOLATION_EXPRESSION, parts: ['{nested}'], span: { start: 1, end: 10 } }]);
  });

  it('emits the expression and transitions to CAST at the cast closing the interpolation, leaving the history alone', () => {
    const cursor = new LexerCursor('{ first ?? second as string }');
    const context: LexerTransitionFunctionContext = { history: [LexerState.ATTRIBUTE], tokens: [] };

    expect(lexInterpolation(cursor, context)).toEqual({
      state: LexerState.CAST,
      tokens: [{ type: TokenType.INTERPOLATION_EXPRESSION, parts: ['first ?? second'], span: { start: 2, end: 17 } }]
    });
    expect(cursor.peekMatch(' as string }')).toBe(true);
  });

  it.each([
    ['a cast inside a call', '{ format(value as string) }', 'format(value as string)'],
    ['a template literal', '{`text`}', '`text`'],
    ['a template literal followed by a space', '{ `text` }', '`text`'],
    ['a template literal followed by other operands', '{`a` + b }', '`a` + b'],
    ['a closing brace in a single-quoted string', '{\'}\' }', '\'}\''],
    ['an opening brace in a double-quoted string', '{"{" }', '"{"'],
    ['an escaped quote in a string', '{\'\\\'}\' }', '\'\\\'}\''],
    ['the other quote in a string', '{"it\'s }" }', '"it\'s }"'],
    ['braces and quotes in a template literal', '{`} { \' "` }', '`} { \' "`'],
    ['an escaped backtick and dollar in a template literal', '{`\\` \\${x}` }', '`\\` \\${x}`'],
    ['a dollar not starting a substitution', '{`$ {` }', '`$ {`'],
    ['a substitution', '{`a ${ b } c` }', '`a ${ b } c`'],
    ['an object literal in a substitution', '{`${ { a: 1 }.a }` }', '`${ { a: 1 }.a }`'],
    ['a nested template literal', '{`a ${ `b ${ c }` } d` }', '`a ${ `b ${ c }` } d`'],
    ['a string with a brace in a substitution', '{`${ \'}\' }` }', '`${ \'}\' }`']
  ])('reads %s as part of the expression', (_name, input, expression) => {
    const context: LexerTransitionFunctionContext = { history: [LexerState.TEXT], tokens: [] };
    expect(lexInterpolation(new LexerCursor(input), context).tokens).toEqual([expect.objectContaining({ parts: [expression] })]);
  });
});
