import type { TokenType } from '../../lexer/types/token-type.enum';

/**
 * The token types the parser has no transition function for.
 */
export type OmittedKeys = Exclude<TokenType, 
 | TokenType.TEXT
 | TokenType.INTERPOLATION_EXPRESSION
 | TokenType.TAG_OPEN_NAME
 | TokenType.TAG_CLOSE_NAME
 | TokenType.IF
 | TokenType.ELSE
 | TokenType.ELSE_IF
 | TokenType.FOR 
 | TokenType.SWITCH
 | TokenType.CASE
 | TokenType.DEFAULT
 | TokenType.HYDRATE
 | TokenType.CLIENT
 | TokenType.PLACEHOLDER
 | TokenType.TRY
 | TokenType.CATCH
 | TokenType.DEFER
 | TokenType.AWAIT
 | TokenType.LOADING
 | TokenType.ERROR
 | TokenType.EMPTY
 | TokenType.IMPORT
 | TokenType.RENDER
 | TokenType.LET
>
