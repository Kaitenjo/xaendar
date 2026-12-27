import { DOUBLE_QUOTE, EQUAL_THEN, GREATER_THEN, LEFT_BRACE, LEFT_BRACKET, LESS_THAN, LPAREN, MINUS, RIGHT_BRACE, RIGHT_BRACKET, RPAREN, SLASH, SPACE } from '../../../costants/chars.constant';
import { isForbiddenNameChar } from '../chars/chars.utils';

/**
 * The prefix of a class binding, `class.active`.
 */
export const CLASS_PREFIX = 'class.';

/**
 * Finds where the name of the class of a class binding ends, `w-1/2` in `class.w-1/2="{ half() }"`: a name the
 * attributes of HTML could not have, since it reaches the browser as a class. What closes a tag, a directive or a block
 * and what starts a value ends it, but in square brackets, or in parentheses following a hyphen, which hold anything
 * without whitespace, double quotes and `<` (`[&>p]:mt-4`, `bg-(--accent)`), and a `/` is part of it when more of the
 * name follows.
 *
 * N.B. The lexer, the parser and the reader of the layout (`template-layout`) read the name here alike: a name one of
 * them ended elsewhere would be an attribute the formatter splits.
 *
 * @param source - The text holding the name.
 * @param start - The offset of the name, after the prefix.
 * @returns The offset after the name: the one of a bracket the name does not close, or closes without opening it.
 */
export function findClassNameEnd(source: string, start: number): number {
  // The brackets open, and where the first of them is
  let depth = 0;
  let open = start;
  let i = start;
  for (; i < source.length; i++) {
    const code = source.charCodeAt(i);
    if (code <= SPACE || code === DOUBLE_QUOTE || code === LESS_THAN) {
      break;
    }

    if (code === LEFT_BRACKET || (code === LPAREN && (depth > 0 || source.charCodeAt(i - 1) === MINUS))) {
      if (depth === 0) {
        open = i;
      }

      depth++;
    } else if (code === RIGHT_BRACKET || code === RPAREN) {
      if (depth === 0) {
        break;
      }

      depth--;
    } else if (depth === 0 && endsClassName(source, i, code)) {
      break;
    }
  }

  return depth ? open : i;
}

/**
 * Tells whether a character out of any bracket ends the name of a class.
 *
 * @param source - The text holding the name.
 * @param offset - The offset of the character.
 * @param code - The code of the character.
 * @returns `true` if the character is not part of the name.
 */
function endsClassName(source: string, offset: number, code: number): boolean {
  switch (code) {
    case EQUAL_THEN:
    case GREATER_THEN:
    case LPAREN:
    case LEFT_BRACE:
    case RIGHT_BRACE:
      return true;

    // The one of `/>` closes the tag
    case SLASH:
      return !/[^\s>="]/.test(source.charAt(offset + 1));

    default:
      return isForbiddenNameChar(code);
  }
}
