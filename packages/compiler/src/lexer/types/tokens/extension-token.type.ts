import type { Dictionary } from '@xaendar/types';
import type { TokenWithSpan } from '../token-with-span.type';
import type { TokenType } from '../token-type.enum';

/**
 * A token of a compiler extension: the keyword of one of its blocks (`@plural`, `@one`) or whatever its lexer states emit.
 * Its parser function is found by the extension and the kind.
 */
export type ExtensionToken = TokenWithSpan<{
  /**
   * Discriminant identifying this token as one of an extension: the enum of the compiler stays closed, an extension names
   * its tokens with `extension` and `kind`.
   */
  type: TokenType.EXTENSION;
  /**
   * The name of the extension.
   */
  extension: string;
  /**
   * What the token is for the extension, e.g. the keyword of a block (`plural`).
   */
  kind: string;
  /**
   * Whether the token is the keyword of a block or of a branch following the content of one, for the tokens the lexer
   * emits for the blocks an extension declares.
   */
  role?: 'block' | 'branch';
  /**
   * The text the token carries, if any.
   */
  value?: string;
  /**
   * What the lexer state of the extension emitting the token attaches to it, for its parser function.
   */
  data?: Dictionary<string, unknown>;
}>;
