import { BYTE_ORDER_MARK } from '../../../costants/chars.constant';
import { COMMENT_END } from '../../../costants/comment.costant';
import type { ImportInsertion } from '../../types/import-insertion.type';
import type { ImportStatementEnd } from '../../types/import-statement-end.type';
import { TokenType } from '../../types/token-type.enum';
import type { ImportToken } from '../../types/tokens/import-token.type';
import { findOpeningBrace, lexImportHeader, readStatementEnd } from '../import-header/import-header.utils';

/**
 * The characters of a path written with an escape between the quotes of an `@import`: the backslash, which starts an
 * escape, the quotes and the line breaks, which the path of a statement cannot hold.
 */
const ESCAPED_PATH_CHARS = /[\\'"\n\r]/g;

/**
 * Computes how to import a symbol in a template: the symbol is added to the statement importing from the same module if
 * there is one, otherwise a new statement is written after the last one, or at the start of the template. The quotes and
 * the closing `;` follow the statement the change is written after; the path of a new statement is written as the lexer
 * reads it back, the quote of the statement and the backslashes it holds escaped.
 *
 * The header of the template is lexed as far as it can be, so that the change can be computed while the rest of the
 * template does not compile.
 *
 * @example
 * getImportInsertion('<p></p>', './a', 'A');                       // { span: { start: 0, end: 0 }, newText: '@import { A } from \'./a\';\n' }
 * getImportInsertion('@import { A } from \'./a\';\n', './a', 'B');  // { span: { start: 11, end: 11 }, newText: ', B' }
 *
 * @param source - The source of the template.
 * @param path - The path of the module, as the statement importing it names it once its escapes are read.
 * @param symbol - The name of the symbol to import.
 * @returns The span and the text to insert.
 */
export function getImportInsertion(source: string, path: string, symbol: string): ImportInsertion {
  const { tokens } = lexImportHeader(source);

  // The tokens of the specifiers of a statement come right before the one of its path
  let specifiers = new Array<ImportToken>();
  let last: ImportStatementEnd | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token.type) {
      case TokenType.IMPORT:
        specifiers.push(token);
        break;

      case TokenType.IMPORT_PATH:
        last = readStatementEnd(source, token);
        // The symbol is added to a statement that imports the module, not to a lazy one
        if (token.parts[0] === path && !specifiers[0].lazy) {
          return addToStatement(source, specifiers, symbol);
        }

        specifiers = [];
        break;

      default:
        specifiers = [];
    }
  }

  const { quote, semicolon } = last ?? { quote: '\'', semicolon: ';' };
  const statement = `@import { ${symbol} } from ${quote}${writePath(path, quote)}${quote}${semicolon}`;
  if (last) {
    return { span: { start: last.end, end: last.end }, newText: `\n${statement}` };
  }

  // After the byte order mark a template may start with: written after the statement, it would be content
  const start = source.charCodeAt(0) === BYTE_ORDER_MARK ? 1 : 0;
  return { span: { start, end: start }, newText: `${statement}\n` };
}

/**
 * Writes the path of a module as it is written between the quotes of an `@import`, so that the lexer reads the same
 * path back (see `lexImportPath`): a backslash and the quote of the statement escaped, a line break by its escape.
 *
 * @example
 * writePath('./o\'brien', '\'');  // './o\\\'brien'
 * writePath('./o\'brien', '"');   // './o\'brien'
 *
 * @param path - The path of the module.
 * @param quote - The quote of the statement.
 * @returns The text to write between the quotes.
 */
function writePath(path: string, quote: string): string {
  return path.replace(ESCAPED_PATH_CHARS, char => {
    switch (char) {
      case '\n':
        return '\\n';

      case '\r':
        return '\\r';

      case '\\':
      case quote:
        return `\\${char}`;

      // The other quote is a character as any other
      default:
        return char;
    }
  });
}

/**
 * Computes how to add a symbol to the braces of an existing statement: after its last specifier, or between the
 * braces when it has none, after the comments they hold.
 *
 * @param source - The source of the template.
 * @param specifiers - The tokens of the specifiers of the statement.
 * @param symbol - The name of the symbol to import.
 * @returns The span and the text to insert.
 */
function addToStatement(source: string, specifiers: readonly ImportToken[], symbol: string): ImportInsertion {
  // A specifier ends at the comma or the brace closing it: the one left by a trailing comma is empty
  let lastNamed = specifiers.length - 1;
  while (lastNamed >= 0 && !specifiers[lastNamed].parts[0]) {
    lastNamed--;
  }

  if (lastNamed < 0) {
    // What the braces hold is replaced, so that the symbol is surrounded by a space on each side: all of it but the
    // comments, which stay before the symbol
    const start = findOpeningBrace(source, specifiers[0]) + 1;
    const end = specifiers[specifiers.length - 1].span.end;
    const commentEnd = source.slice(start, end).lastIndexOf(COMMENT_END);
    return { span: { start: commentEnd === -1 ? start : start + commentEnd + COMMENT_END.length, end }, newText: ` ${symbol} ` };
  }

  // After the specifier and the comments following it, which only the whitespace the lexer reads there separates from
  // its comma or its brace: a no-break space or a form feed is a character of the specifier
  const { span: { end }, specifierSpan } = specifiers[lastNamed];
  const commentEnd = source.slice(specifierSpan.end, end).lastIndexOf(COMMENT_END);
  const position = commentEnd === -1 ? specifierSpan.end : specifierSpan.end + commentEnd + COMMENT_END.length;
  return { span: { start: position, end: position }, newText: `, ${symbol}` };
}
