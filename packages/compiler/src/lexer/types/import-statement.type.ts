/**
 * An `@import` statement of the header of a template, read from its source.
 */
export type ImportStatement = {
  /**
   * The offset the statement starts at, on its `@import` keyword.
   */
  readonly start: number;
  /**
   * The offset the statement ends at, after its `;` if it has one.
   */
  readonly end: number;
  /**
   * The path of the module, its escapes read (`./it's` for `'./it\'s'`): what tells one module from another.
   */
  readonly path: string;
  /**
   * The path as written between its quotes, with its escapes: what a statement written again holds.
   */
  readonly writtenPath: string;
  /**
   * The specifiers between the braces as written (`A`, `A as B`), the empty ones left by a trailing comma excluded.
   */
  readonly specifiers: string[];
  /**
   * Whether the statement is `@import lazy`.
   */
  readonly lazy: boolean;
  /**
   * The quote of the path.
   */
  readonly quote: string;
  /**
   * The `;` closing the statement, empty if it has none.
   */
  readonly semicolon: string;
  /**
   * Whether the specifiers are written on several lines.
   */
  readonly multiline: boolean;
  /**
   * What a statement holding comments between its keyword and its path (`@import { A, <!-- B, --> C } from './a';`)
   * is written with, `undefined` when it holds none: its text as written, the specifiers it was read with, joined by
   * commas, and its comments, each after a space. Such a statement is left as written while what it imports does not
   * change; written again, it is followed by its comments.
   */
  readonly written?: { readonly text: string, readonly specifiers: string, readonly comments: string };
  /**
   * The comments written after the statement, as written with the whitespace before them: the ones up to the next
   * statement, or the ones on the line of the last statement. Empty when there are none.
   */
  comments: string;
};
