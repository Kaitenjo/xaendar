import { COMMA, CR, LEFT_BRACE, LF, RIGHT_BRACE, SPACE, TAB } from '../../../costants/chars.constant';
import type { Span } from '../../../types/span.type';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import type { ImportToken } from '../../types/tokens/import-token.type';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';

/**
 * The `lazy` modifier of an `@import`, followed by the brace or by spaces.
 */
const LAZY_KEYWORD = /lazy(?=[\s{])/y;

/**
 * Lexes the specifiers of an `@import` statement, from what follows the keyword to the `}` closing them: the optional
 * `lazy` modifier, the `{`, and a token for each specifier, the empty one a trailing comma leaves included.
 *
 * @param cursor - The lexer cursor, positioned after `@import`.
 * @param _context - The lexer context, which is not read.
 * @returns Transition result with the IMPORT tokens, and the state reading the path of the module.
 * @throws If the keyword is not followed by `{`.
 */
export function lexImport(cursor: LexerCursor, _context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let importValue = '';
  let importStart = cursor.currentChar.index + 1;
  // Where the specifier being read is written: the offset of its first character, and the one after its last character
  let specifierStart = 0;
  let specifierEnd = 0;
  const retVal: LexerTransitionFunctionReturnType = {
    state: LexerState.IMPORT_PATH,
    tokens: []
  }

  /*
    Skip all the spaces between @import and the '{'
            |
            ˅
    @import   { ...
  */
  cursor.skipSpaces();

  /*
    The modifier is written between @import and the '{'; the symbols are checked, not imported by the template
    module, so the bundler can load them on demand
           |
           ˅
    @import lazy { ...
  */
  const lazy = cursor.peekMatch(LAZY_KEYWORD);
  if (lazy) {
    cursor.advance(4);
    cursor.skipSpaces();
  }

  cursor.advance();
  if (cursor.currentChar.code !== LEFT_BRACE) {
    throw 'Expected { after @import';
  }

  while (read) {
    switch (cursor.peek()) {
      /*
        Whatever whitespace is written, a line break too (a statement written on several lines), the specifier gets
        one space: the tools compare it with the regular form of a specifier, `Name as Alias`
      */
      case SPACE:
      case TAB:
      case LF:
      case CR:
        cursor.skipSpaces();

        /*
          If import is not followed by ',' or '{' it means it would be followed by 
          the 'as' keyword to alias it
        */
        if (importValue && cursor.peek() !== COMMA && cursor.peek() !== RIGHT_BRACE) {
          importValue = `${importValue} `;
        }
        break;

      case COMMA:
        addImport(retVal, cursor, importValue, importStart, importValue ? { start: specifierStart, end: specifierEnd } : undefined, lazy);
        importValue = '';
        importStart = cursor.currentChar.index + 1;
        break;

      case RIGHT_BRACE:
        addImport(retVal, cursor, importValue, importStart, importValue ? { start: specifierStart, end: specifierEnd } : undefined, lazy);
        read = false;
        break;

      default:
        cursor.advance();
        if (!importValue) {
          specifierStart = cursor.currentChar.index;
        }

        specifierEnd = cursor.currentChar.index + 1;
        importValue = `${importValue}${cursor.currentChar.value}`;
    }
  }

  return retVal
}

/**
 * Emits the token of a specifier, and passes over the comma or the brace closing it.
 *
 * @param retVal - The transition result the token is added to.
 * @param cursor - The lexer cursor, before the comma or the brace closing the specifier.
 * @param value - The specifier, in its regular form.
 * @param start - The offset the token starts at, after the separator before the specifier.
 * @param specifierSpan - Where the specifier is written, `undefined` for an empty one.
 * @param lazy - Whether the statement is an `@import lazy`.
 */
function addImport(retVal: LexerTransitionFunctionReturnType, cursor: LexerCursor, value: string, start: number, specifierSpan: Span | undefined, lazy: boolean): void {
  const end = cursor.currentChar.index + 1;
  cursor.advance();
  const token: ImportToken = {
    type: TokenType.IMPORT,
    parts: [value],
    span: {
      start,
      end
    },
    specifierSpan: specifierSpan ?? { start: end, end }
  };
  if (lazy) {
    token.lazy = true;
  }

  retVal.tokens!.push(token);
}