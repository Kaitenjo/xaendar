import type { NoArgsFunction } from '@xaendar/types';
import { ASTNodeType, TokenType, type ASTNode, type ExtensionNode, type ExtensionToken, type ParserCursor } from '../../../extension-api';
import { BANG_SYNTAX_ERROR } from './lex-bang.state';

/**
 * Parses a `@bang`: its keyword, then the token of its count the lexer state reads. The node keeps the count in its data.
 *
 * @param cursor - The parser cursor positioned on the keyword.
 * @param _parseNode - Unused.
 * @param token - The keyword.
 * @returns The node of kind `bang`.
 * @throws When the count does not follow the keyword.
 */
export function parseBang(cursor: ParserCursor, _parseNode: NoArgsFunction<ASTNode | undefined>, token: ExtensionToken): ExtensionNode {
  // consume the keyword
  cursor.advance();
  const count = cursor.peek();
  if (count.type !== TokenType.EXTENSION || count.kind !== 'count') {
    throw new Error(BANG_SYNTAX_ERROR, { cause: token.span });
  }

  // consume the count
  cursor.advance();
  return {
    type: ASTNodeType.Extension,
    extension: token.extension,
    kind: token.kind,
    parameters: [],
    children: [],
    branches: [],
    data: { count: Number(count.value) },
    span: { start: token.span.start, end: count.span.end }
  };
}
