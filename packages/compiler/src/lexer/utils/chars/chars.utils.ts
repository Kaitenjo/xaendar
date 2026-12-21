import { A, BACKSLASH, CR, DELETE, DOLLAR, DOUBLE_QUOTE, FF, LESS_THAN, LF, NINE, SINGLE_QUOTE, SPACE, TAB, UNDERSCORE, Z, ZERO, a, z } from '../../../costants/chars.constant';

/**
 * Checks whether a text holds at least one character that is not whitespace laying out the template (see
 * {@link isAsciiWhitespace}): a text made of nothing else is the inter-element whitespace of HTML, which the lexer drops.
 *
 * N.B. Not `/\S/`: what JavaScript calls whitespace holds characters a browser renders, a no-break space, an
 * ideographic space, U+FEFF, and a text made of them (`<td>`, a no-break space, `</td>`) was dropped as blank.
 *
 * @param str - The text to check.
 * @returns `true` if the text holds content, `false` if it is empty or made of ASCII whitespace alone.
 */
export function isNotBlank(str: string): boolean {
  /*
    Differently from the approach of the other functions
    here we are working with string and not numbers.

    Number checks are usually faster when checking a character is
    included in a specific range.
    For this case we are checking if the string contains at least one char
    different from a list of non adiacent characters in the ASCII code, resulting
    in a very long condition with multiple OR

    This has been proven slower than using a regex
  */
  return /[^ \t\n\f\r]/.test(str);
}

/**
 * Tells whether a character is whitespace laying out the content of a template: the ASCII whitespace of HTML, a space,
 * a tab, a line feed, a form feed or a carriage return. Every other character of a text is content, the ones
 * JavaScript reads as whitespace included (a no-break space, an ideographic space, U+FEFF).
 *
 * @param code - The code of the character.
 * @returns `true` for a space, a tab, a line feed, a form feed or a carriage return.
 */
export function isAsciiWhitespace(code: number): boolean {
  return code === SPACE || code === TAB || code === LF || code === FF || code === CR;
}

/**
 * Finds where the content of a text starts, after the whitespace laying it out (see {@link isAsciiWhitespace}).
 *
 * N.B. Deliberate, for speed: a loop, here and in {@link findContentEnd}, not a regular expression. The one anchored at
 * the end of a text tried every run of spaces of the text again, quadratic for a text holding thousands of them.
 *
 * @param text - The text.
 * @returns The offset of its first character that is not ASCII whitespace, its length when it holds none.
 */
export function findContentStart(text: string): number {
  let start = 0;
  while (start < text.length && isAsciiWhitespace(text.charCodeAt(start))) {
    start++;
  }

  return start;
}

/**
 * Finds where the content of a text ends, before the whitespace laying it out (see {@link isAsciiWhitespace}).
 *
 * @param text - The text.
 * @returns The offset after its last character that is not ASCII whitespace, `0` when it holds none.
 */
export function findContentEnd(text: string): number {
  let end = text.length;
  while (end > 0 && isAsciiWhitespace(text.charCodeAt(end - 1))) {
    end--;
  }

  return end;
}

/**
 * Removes the whitespace laying out a text from both its ends (see {@link isAsciiWhitespace}), and nothing else: unlike
 * `String.prototype.trim`, it keeps a no-break space, which is content.
 *
 * @param text - The text.
 * @returns The text without the ASCII whitespace around it.
 */
export function trimAsciiWhitespace(text: string): string {
  return text.slice(findContentStart(text), findContentEnd(text));
}

/**
 * The first character of an identifier of JavaScript, as the source of a pattern with the `u` flag: `$`, `_` or a
 * character of `ID_Start`, a letter of any script.
 *
 * N.B. A name a template declares or reads is an identifier of JavaScript, not of ASCII alone: `città` names a member
 * of a component, so it names a `@let`, a template or an import too. Every pattern reading one is built from these
 * sources: a pattern of its own (`[\w$]`) read some names and not others, with a generic error for the ones it missed.
 */
export const IDENTIFIER_START = '[$_\\p{ID_Start}]';

/**
 * A character an identifier of JavaScript goes on with, as the source of a pattern with the `u` flag: `$`, a character
 * of `ID_Continue` (letters, digits, `_`, combining marks) or a zero width joiner. The second half of a character
 * outside the basic plane is one too, for the patterns matched one character of the text at a time: the name is then
 * checked whole (`isValidIdentifier`).
 */
export const IDENTIFIER_PART = '[$\\p{ID_Continue}\\u200c\\u200d\\udc00-\\udfff]';

/**
 * An identifier of JavaScript, as the source of a pattern with the `u` flag.
 */
export const IDENTIFIER = `${IDENTIFIER_START}${IDENTIFIER_PART}*`;

/**
 * A character beyond ASCII an identifier goes on with, either half of a character outside the basic plane included.
 */
const UNICODE_IDENTIFIER_PART = /[\ud800-\udfff\p{ID_Continue}\u200c-\u200d]/u;

/**
 * Tells whether a character can be part of a name the template declares, e.g. the one of a template in `@render row()`
 * or the one of a `@let`: a character of an identifier of JavaScript (see {@link IDENTIFIER_PART}).
 *
 * @param code - The code of the character.
 * @returns `true` for a letter of any script, a digit, `_` or `$`.
 */
export function isIdentifierChar(code: number): boolean {
  return (code >= a && code <= z) || (code >= A && code <= Z) || (code >= ZERO && code <= NINE) || code === UNDERSCORE || code === DOLLAR ||
    (code > DELETE && UNICODE_IDENTIFIER_PART.test(String.fromCharCode(code)));
}

/**
 * Tells whether a character cannot be part of the name of an attribute, of an event or of the selector of a directive,
 * as in HTML: a quote and `<`, a parse error of the tokenizer of HTML in the name of an attribute, and `\` and the
 * control characters, which no name of HTML, of the DOM or of a directive holds.
 *
 * N.B. The generated code writes these names as they are between single quotes (`name: 'title'`): rejecting the
 * characters that would end the string or change its value is what keeps a name from writing code. Do not let one of
 * them through, nor escape the names in the generator instead.
 *
 * @param code - The code of the character.
 * @returns `true` for `"`, `'`, `<`, `\`, and the control characters (U+0000 to U+001F and U+007F).
 */
export function isForbiddenNameChar(code: number): boolean {
  return code === DOUBLE_QUOTE || code === SINGLE_QUOTE || code === LESS_THAN || code === BACKSLASH || code < SPACE || code === DELETE;
}

/**
 * Finds the first character of a name that {@link isForbiddenNameChar} rejects.
 *
 * @param name - The name.
 * @returns The offset of the character, `-1` when the name holds none.
 */
export function findForbiddenNameChar(name: string): number {
  for (let i = 0; i < name.length; i++) {
    if (isForbiddenNameChar(name.charCodeAt(i))) {
      return i;
    }
  }

  return -1;
}

/**
 * Describes a character {@link isForbiddenNameChar} rejects, for the message of the error reporting it.
 *
 * @param code - The code of the character.
 * @returns The character between single quotes, or its code point (`U+0007`) for a control character.
 */
export function describeNameChar(code: number): string {
  return code < SPACE || code === DELETE ? `U+${code.toString(16).toUpperCase().padStart(4, '0')}` : `'${String.fromCharCode(code)}'`;
}

/**
 * Tells whether a character is an ASCII letter, the first character of a tag name, as in HTML.
 *
 * @param code - The code of the character.
 * @returns `true` for a letter from `a` to `z` or from `A` to `Z`.
 */
export function isAsciiLetter(code: number): boolean {
  return (code >= a && code <= z) || (code >= A && code <= Z);
}

/**
 * Tells whether a character is whitespace separating what a tag, a block or an expression holds: a space, a tab or a
 * line break. The whitespace of a text is told by {@link isAsciiWhitespace}.
 *
 * @param code - The code of the character.
 * @returns `true` for a space, a tab, a line feed or a carriage return.
 */
export function isWhitespace(code: number): boolean {
  return code === SPACE || code === TAB || code === LF || code === CR;
}
