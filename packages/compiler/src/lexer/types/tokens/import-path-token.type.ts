import type { Span } from '../../../types/span.type';
import { TokenType } from '../token-type.enum';
import type { TokenWithSpan } from '../token-with-span.type';

/**
 * Token emitted when the lexer consumes an @import
 */
export type ImportPathToken = TokenWithSpan<{
  /**
   * Discriminant identifying this token as an import.
   */
  type: TokenType.IMPORT_PATH,
  /**
   * `parts[0]` is the path of the module: what is written between the quotes, its escapes read as JavaScript reads them.
   */
  parts: [path: string],
  /**
   * Where the path is written, between its quotes: the character before it is the quote opening it, and the token
   * ends after the quote closing it, or after the `;` closing the statement.
   */
  pathSpan: Span
}>
