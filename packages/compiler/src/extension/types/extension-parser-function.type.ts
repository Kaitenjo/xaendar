import type { NoArgsFunction } from '@xaendar/types';
import type { ExtensionToken } from '../../lexer/types/tokens/extension-token.type';
import type { ParserCursor } from '../../parser/models/parser-cursor/parser-cursor.model';
import type { ASTNodeWithOptionalSpan } from '../../parser/types/ast-node-with-optional-span.type';
import type { ASTNode } from '../../parser/types/ast.type';

/**
 * Parses a token of an extension into a node, as the parser functions of the compiler do: the cursor is on the token, and
 * is left on the last token of the node, which the parser then moves past.
 *
 * @param cursor - The parser cursor positioned on the token.
 * @param parseNode - Parses the next node.
 * @param token - The token.
 * @returns The node, of an extension (`type: 'extension'`), its span optional: the parser gives the one of its tokens.
 * @throws An `Error`, whose `cause` is the span it is about, when the tokens are not valid.
 */
export type ExtensionParserFunction = (cursor: ParserCursor, parseNode: NoArgsFunction<ASTNode | undefined>, token: ExtensionToken) => ASTNodeWithOptionalSpan;
