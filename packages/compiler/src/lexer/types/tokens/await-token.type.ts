import { TokenType } from '../token-type.enum';
import type { TokenWithSpan } from '../token-with-span.type';

/**
 * Token emitted when the lexer encounters an `@await` keyword.
 */
export type AwaitToken = TokenWithSpan<{
  /**
   * Discriminant identifying this token as an await keyword.
   */
  type: TokenType.AWAIT
}>
