import type { Span } from '../../../types/span.type';
import { TokenType } from '../token-type.enum';
import type { TokenWithSpan } from '../token-with-span.type';

/**
 * Token emitted when the lexer consumes a specifier of an @import. Its span goes from the separator before the
 * specifier (the keyword for the first one, a comma for the others) to the comma or the brace closing it: it covers
 * the spaces and the comments around the specifier, and what precedes the `{` for the first one.
 */
export type ImportToken = TokenWithSpan<{
  /**
   * Discriminant identifying this token as an import.
   */
  type: TokenType.IMPORT,
  /**
   * The specifier in a regular form: without the whitespace around it, a single space where it holds some
   * (`Name as Alias`). Empty for the specifier a trailing comma leaves.
   */
  parts: [import: string],
  /**
   * Where the specifier itself is written, from the first character of the name it imports to the last one of its
   * local name; empty, at the end of the token, when the specifier is.
   *
   * N.B. The names of a specifier are located from here, never by looking for `parts[0]` in the template: the
   * specifier may be written with more whitespace than its regular form, and the search may stop before it, on the
   * `a` of `@import lazy { a }`.
   */
  specifierSpan: Span,
  /**
   * Whether the statement is `@import lazy`: its modules are not imported by the template module.
   */
  lazy?: true
}>
