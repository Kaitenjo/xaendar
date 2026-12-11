import { BACKSLASH, CR, DOUBLE_QUOTE, LF, SINGLE_QUOTE } from '../../../costants/chars.constant';
import { fromStringLiteral } from '../../../generator/utils/generator/generator.utils';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';

/**
 * What follows the path of a statement when it ends with a `;`: spaces or tabs, then the `;`.
 */
const STATEMENT_END = /[ \t]*;/y;

export function lexImportPath(cursor: LexerCursor, _context: LexerTransitionFunctionContext): LexerTransitionFunctionReturnType {
  let read = true;
  let path = '';
  let retVal!: LexerTransitionFunctionReturnType
  let singleQuote = false;

  /*
    Skip all the spaces between '}' and the from
      |
      ˅
    }    from
  */
  cursor.skipSpaces();

  if (!cursor.peekMatch('from')) {
    throw 'Expected \'from\' keyword after import list';
  }

  cursor.advance(4);

  /*
    Skip all the spaces between from and the path delimiter
          |
          ˅
    from    'my/path/...'
  */
  cursor.skipSpaces();


  // Consume ' or "
  cursor.advance();
  
  switch (cursor.currentChar.code) {
    case SINGLE_QUOTE:
      singleQuote = true;
      break;

    case DOUBLE_QUOTE:
      break;
    
    default:
      throw `Import statement must start with ' or ".\nFound character ${cursor.currentChar.value}`;
  }

  const delimiter = singleQuote ? SINGLE_QUOTE : DOUBLE_QUOTE;
  const pathStart = cursor.currentChar.index + 1;

  while (read) {
    switch (cursor.peekVerbatim()) {
      case delimiter: {
        const pathEnd = cursor.currentChar.index + 1;
        cursor.advance();
        // The `;` closing the statement, as in JavaScript, is part of it with the spaces before it: it is not a text of the template
        if (cursor.peekMatch(STATEMENT_END)) {
          cursor.skipSpaces();
          cursor.advance();
        }

        read = false;
        retVal = {
          state: LexerState.TEXT,
          tokens: [{
            type: TokenType.IMPORT_PATH,
            parts: [path],
            pathSpan: { start: pathStart, end: pathEnd }
          }]
        }
        break;
      }

      // A string of JavaScript holds no line break: the path is never closed
      case LF:
      case CR:
        throw 'The path of an @import ends on its line: close its quote before the line break';

      // An escaped character, the delimiter included, is read as JavaScript reads it
      case BACKSLASH:
        cursor.advance(2);
        path = `${path}${fromStringLiteral(`\\${cursor.currentChar.value}`)}`;
        break;

      default:
        cursor.advance();
        path = `${path}${cursor.currentChar.value}`;
    }
  }


  return retVal
}