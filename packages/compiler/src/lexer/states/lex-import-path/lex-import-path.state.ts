import { Dictionary } from '@xaendar/types';
import { BACKSLASH, CR, DOUBLE_QUOTE, LEFT_BRACE, LF, RIGHT_BRACE, SINGLE_QUOTE } from '../../../costants/chars.constant';
import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';
import { LexerState } from '../../types/lexer-state.enum';
import { TokenType } from '../../types/token-type.enum';
import { LexerTransitionFunctionContext } from '../../types/transition-function/transition-function-context.type';
import { LexerTransitionFunctionReturnType } from '../../types/transition-function/transition-function-return-type.type';

/**
 * What follows the path of a statement when it ends with a `;`: spaces or tabs, then the `;`.
 */
const STATEMENT_END = /[ \t]*;/y;

/**
 * The escapes of a string a module rejects, after their backslash: a digit, but a `0` no other digit follows (the legacy
 * octal escapes, `\8` and `\9`).
 */
const DIGIT_ESCAPE = /[1-9]|0[0-9]/y;

/**
 * The characters the escapes of a string made of a letter stand for, by that letter: after a backslash, any other
 * character but a digit, `u`, `x` and a line break stands for itself (`\'`, `\\`, `\a`).
 */
const LETTER_ESCAPES: Readonly<Dictionary<string, string>> = {
  b: '\b',
  f: '\f',
  n: '\n',
  r: '\r',
  t: '\t',
  v: '\v'
};

/**
 * The last code point: a Unicode escape past it (`\u{110000}`) stands for no character.
 */
const LAST_CODE_POINT = 0x10FFFF;

/**
 * The error of an escape a string of a module cannot hold.
 */
const INVALID_ESCAPE = 'The path of an @import holds an escape a module rejects: write \\x with two hexadecimal digits, \\u with four or a code point between braces, and no octal escape but \\0 before no other digit';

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

      // An escape, the one of the delimiter included, is read as JavaScript reads it
      case BACKSLASH:
        cursor.advance();
        path = `${path}${readEscape(cursor)}`;
        break;

      default:
        cursor.advance();
        path = `${path}${cursor.currentChar.value}`;
    }
  }


  return retVal
}

/**
 * Reads an escape of the path of an `@import` as JavaScript reads the one of a string of a module: a letter standing for
 * a control character (`\n`, `\t`), `\0` before no other digit, a hexadecimal escape (`\xe8`), a Unicode escape
 * (`\u00e8`, `\u{1F600}`), a line continuation, which stands for nothing (a CR followed by a LF is one), or any other
 * character, which stands for itself (`\'`, `\\`).
 *
 * N.B. Every escape is read whole: reading only the character after the backslash, `'./\u0061'` was the path
 * `./u0061` and `'./a\tb'` the path `./atb`, not the module the code around the template imports.
 *
 * @param cursor - The lexer cursor, on the backslash starting the escape.
 * @returns The characters the escape stands for, none for a line continuation.
 * @throws If a module rejects the escape: a digit but `\0` before no other digit (a legacy octal escape, `\8`, `\9`), a
 *   hexadecimal or a Unicode escape without its digits, or past the last code point; the error of the end of the input
 *   when it ends in the escape.
 */
function readEscape(cursor: LexerCursor): string {
  if (cursor.peekMatch(DIGIT_ESCAPE)) {
    throw INVALID_ESCAPE;
  }

  cursor.advance();
  const { value } = cursor.currentChar;
  switch (value) {
    case 'x':
      return String.fromCharCode(readHexDigits(cursor, 2));

    case 'u':
      return readUnicodeEscape(cursor);

    case '0':
      return '\0';

    // A line continuation stands for nothing, a CR followed by a LF being one line break
    case '\r':
      if (cursor.peekVerbatim() === LF) {
        cursor.advance();
      }

      return '';

    case '\n':
    case '\u2028':
    case '\u2029':
      return '';

    default:
      return LETTER_ESCAPES[value] ?? value;
  }
}

/**
 * Reads a Unicode escape after its `u`: four hexadecimal digits, or the ones of a code point between braces.
 *
 * @param cursor - The lexer cursor, on the `u`.
 * @returns The character the escape stands for.
 * @throws If a digit is missing, or the code point is past the last one, the error falling on the digit taking it past.
 */
function readUnicodeEscape(cursor: LexerCursor): string {
  if (cursor.peekVerbatim() !== LEFT_BRACE) {
    return String.fromCharCode(readHexDigits(cursor, 4));
  }

  cursor.advance();
  // At least one digit, each one checked before the cursor passes it: the error falls on the digit taking the code point
  // past the last one
  let codePoint = 0;
  do {
    codePoint = codePoint * 16 + peekHexDigit(cursor);
    if (codePoint > LAST_CODE_POINT) {
      throw INVALID_ESCAPE;
    }

    cursor.advance();
  } while (cursor.peekVerbatim() !== RIGHT_BRACE);

  cursor.advance();
  return String.fromCodePoint(codePoint);
}

/**
 * Reads the hexadecimal digits of an escape.
 *
 * @param cursor - The lexer cursor, before the digits.
 * @param count - How many digits the escape takes.
 * @returns Their value.
 * @throws If a character is not a hexadecimal digit.
 */
function readHexDigits(cursor: LexerCursor, count: number): number {
  let value = 0;
  for (let i = 0; i < count; i++) {
    value = value * 16 + peekHexDigit(cursor);
    cursor.advance();
  }

  return value;
}

/**
 * Peeks a hexadecimal digit of an escape, in either case, without passing it: the error of a character that is not one
 * falls on that character.
 *
 * @param cursor - The lexer cursor, before the digit.
 * @returns Its value.
 * @throws If the next character is not a hexadecimal digit; the error of the end of the input when there is none.
 */
function peekHexDigit(cursor: LexerCursor): number {
  const digit = parseInt(String.fromCharCode(cursor.peekVerbatim()), 16);
  if (Number.isNaN(digit)) {
    throw INVALID_ESCAPE;
  }

  return digit;
}
