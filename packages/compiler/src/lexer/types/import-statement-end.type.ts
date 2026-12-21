/**
 * How an `@import` statement ends, after its braces, as the lexer read it.
 */
export type ImportStatementEnd = {
  /**
   * The offset the statement ends at, after its `;` if it has one.
   */
  readonly end: number;
  /**
   * The quote of the path.
   */
  readonly quote: string;
  /**
   * The `;` closing the statement, empty if it has none.
   */
  readonly semicolon: string;
  /**
   * The path as written between its quotes, with its escapes.
   */
  readonly writtenPath: string;
};
