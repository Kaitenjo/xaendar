import { LexerState, TokenType, type LexerCursor, type LexerTransitionFunctionReturnType } from '../../../extension-api';
import { FAKE_EXTENSION_NAME } from '../fake-extension-name.constant';

/**
 * What follows `@bang`: how many marks to write, then a semicolon.
 */
const BANG_COUNT = /[0-9]+;/y;

/**
 * What is wrong with a `@bang`.
 */
export const BANG_SYNTAX_ERROR = '@bang writes how many marks to render, ending with a semicolon, e.g. @bang 3;';

/**
 * The lexer state of `@bang`, the construct of the fake extension that reads its own syntax: `@bang 3;` emits the token of
 * its count, then the lexer reads the text again.
 *
 * @param cursor - The lexer cursor, after the keyword.
 * @returns The token of the count.
 * @throws When the count is missing or not followed by a semicolon.
 */
export function lexBang(cursor: LexerCursor): LexerTransitionFunctionReturnType {
  if (!cursor.peekMatch(BANG_COUNT)) {
    throw BANG_SYNTAX_ERROR;
  }

  const start = cursor.currentChar.index + 1;
  const end = BANG_COUNT.lastIndex;
  cursor.advance(end - start);
  return {
    state: LexerState.TEXT,
    tokens: [{ type: TokenType.EXTENSION, extension: FAKE_EXTENSION_NAME, kind: 'count', value: cursor.source.slice(start, end - 1), span: { start, end } }]
  };
}
