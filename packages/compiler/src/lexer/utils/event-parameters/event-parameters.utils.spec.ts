import { describe, expect, it } from 'vitest';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { closeEventParameters } from './event-parameters.utils';

describe('closeEventParameters', () => {
  it('consumes the parenthesis and the double quote, and returns to the bindings of the tag', () => {
    const cursor = new LexerCursor(')" ');

    expect(closeEventParameters(cursor, { history: [], tokens: [] })).toBe(LexerState.TAG_BODY);
    expect(cursor.currentChar.value).toBe('"');
  });

  it('returns to the bindings of the construct the event binding is declared in', () => {
    expect(closeEventParameters(new LexerCursor(')"'), { history: [LexerState.DIRECTIVE], tokens: [] })).toBe(LexerState.DIRECTIVE_BODY);
  });

  it.each([') "', ')>', ')/>', ')\n'])('tells to close the value right after the call, %j', input => {
    expect(() => closeEventParameters(new LexerCursor(input), { history: [], tokens: [] })).toThrow('The value of a listener ends with its call: write \'"\' right after the \')\'');
  });

  it.each(['); close()"', ') + save()"', ')`a`"'])('tells that a listener makes one call when something else follows it, %j', input => {
    expect(() => closeEventParameters(new LexerCursor(input), { history: [], tokens: [] })).toThrow('A listener makes one call: do the rest in a method');
  });
});
