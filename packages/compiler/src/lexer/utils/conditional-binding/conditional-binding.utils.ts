import { LexerCursor } from '../../types/lexer-cursor/lexer-cursor.model';

/**
 * Matches the flow-control keywords a conditional binding is declared with among the bindings of a tag.
 * The whitespace after it (a space, a tab or a line break, as after the keyword of a block: see `lexFlowControl`)
 * tells a keyword apart from a longer word sharing its prefix, e.g. `@iffy`.
 */
const KEYWORD = /@(?:if|else|switch|case|default)[ \t\r\n]/y;

/**
 * Tells whether the `@` the cursor is positioned on starts a flow-control keyword of a conditional binding,
 * i.e. `@if`, `@else if`, `@else`, `@switch`, `@case` or `@default`, rather than a directive or a misplaced `@`.
 *
 * The keywords are recognised wherever a binding can be declared: it is up to the parser to reject the misplaced ones.
 *
 * @param cursor - The lexer cursor positioned on the `@` character.
 * @returns `true` if a flow-control keyword follows, `false` otherwise.
 */
export function isConditionalBindingKeyword(cursor: LexerCursor): boolean {
  return cursor.peekMatch(KEYWORD);
}
