import { LEFT_BRACE, SEMICOLON } from '../../../costants/chars.constant';
import { COMMENT_END, COMMENT_START } from '../../../costants/comment.costant';
import { Lexer } from '../../lexer/lexer';
import type { ImportStatementEnd } from '../../types/import-statement-end.type';
import type { LexerTolerantResult } from '../../types/lexer-tolerant-result.type';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import type { ImportPathToken } from '../../types/tokens/import-path-token.type';
import type { ImportToken } from '../../types/tokens/import-token.type';

/**
 * The text that may separate the `@import` statements: the whitespace laying out a template (see `isAsciiWhitespace`)
 * and the `;` closing a statement.
 */
const STATEMENT_SEPARATOR = /^[; \t\n\f\r]*$/;

/**
 * Tells whether a text is only what separates the `@import` statements of a template: spaces, line breaks and `;`.
 * Any other character is content, which ends the header, a no-break space too.
 *
 * @param text - The text.
 * @returns Whether the text can be in the header of a template.
 */
export function isImportSeparator(text: string): boolean {
  return STATEMENT_SEPARATOR.test(text);
}

/**
 * Tells whether a token ends the header of a template, the `@import` statements it starts with: the first one that
 * is neither part of a statement nor the text between two statements.
 *
 * @param token - The token.
 * @returns Whether the token follows the header.
 */
function isAfterImportHeader(token: Token): boolean {
  switch (token.type) {
    case TokenType.IMPORT:
    case TokenType.IMPORT_PATH:
      return false;

    case TokenType.TEXT:
      return !isImportSeparator(token.parts[0]);

    default:
      return true;
  }
}

/**
 * Lexes the header of a template, the `@import` statements it starts with, and nothing else: the statements are only
 * valid before the rest of the template, so the editor tooling, which asks for them at every keystroke, doesn't need
 * to lex the whole of it. The last token is the first one following the header, if the template has more than it.
 *
 * @example
 * lexImportHeader('@import { A } from \'./a\';\n<p>text</p>').tokens;  // the tokens of the statement, then the one of the tag
 *
 * @param source - The source of the template.
 * @returns The tokens of the header, the state the lexer stopped in, and the error of the statement of the header that
 *   could not be lexed, if any: the tokens are then the ones before it.
 */
export function lexImportHeader(source: string): LexerTolerantResult {
  return new Lexer(source).tokenizeTolerant(isAfterImportHeader);
}

/**
 * Reads how an `@import` statement ends from the token of its path, where the lexer recorded it.
 *
 * N.B. The end of a statement is never read again with a pattern: only the lexer tells the quotes of a path from
 * the ones it holds (`"./it's"`, `'./it\'s'`) and passes over a comment written before the path, so a pattern
 * matched no statement written so, or ended it inside its path.
 *
 * @example
 * readStatementEnd('@import { A } from "./it\'s" ;', token);  // { end: 29, quote: '"', semicolon: ';', writtenPath: './it\'s' }
 *
 * @param source - The source of the template.
 * @param token - The token of the path of the statement.
 * @returns Where the statement ends, the quote of its path, its `;` and its path as written.
 */
export function readStatementEnd(source: string, { span: { end }, pathSpan }: ImportPathToken): ImportStatementEnd {
  return {
    end,
    quote: source[pathSpan.start - 1],
    // The token ends after the quote closing the path, or after the `;` closing the statement
    semicolon: source.charCodeAt(end - 1) === SEMICOLON ? ';' : '',
    writtenPath: source.slice(pathSpan.start, pathSpan.end)
  };
}

/**
 * Finds the `{` opening the braces of an `@import` statement from the token of its first specifier, whose span starts
 * right after the keyword: what the lexer passes over up to the brace is skipped, the whitespace, the `lazy` modifier and
 * the comments, each ended at the first `-->` after its `<!--`, as the lexer ends it.
 *
 * N.B. Never the first `{` after the keyword: a comment written before the braces may hold one (`@import <!-- { --> {`),
 * and a change written after it went inside the comment, the brace of the statement replaced.
 *
 * @example
 * findOpeningBrace('@import <!-- { --> { A } from \'./a\';', token);  // 19
 *
 * @param source - The source of the template.
 * @param token - The token of the first specifier of the statement.
 * @returns The offset of the `{`.
 */
export function findOpeningBrace(source: string, { span: { start } }: ImportToken): number {
  let index = start;
  // The lexer read the statement up to its braces: every comment written before them is closed
  while (source.charCodeAt(index) !== LEFT_BRACE) {
    index = source.startsWith(COMMENT_START, index) ? source.indexOf(COMMENT_END, index + COMMENT_START.length) + COMMENT_END.length : index + 1;
  }

  return index;
}
