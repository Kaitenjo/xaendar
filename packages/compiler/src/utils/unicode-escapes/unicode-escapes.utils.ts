/**
 * Matches a Unicode escape of JavaScript, which a name can be written with: `\u0069tem`, `\u{69}tem`.
 */
const UNICODE_ESCAPE = /\\u(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]{4}))/g;

/**
 * The last code point: an escape past it stands for no character, and is an error of the expression holding it.
 */
const LAST_CODE_POINT = 0x10FFFF;

/**
 * Writes the Unicode escapes of a text holding code as the characters they stand for, so that what looks for names in
 * the text, without parsing it, finds a name written with one as the code reads it: `\u0069tem.select` is `item.select`,
 * `\u0024event` is `$event`.
 *
 * The escapes of its strings are written alike: what looks for names reads a wider set of them, never a narrower one.
 *
 * @param text - The text, e.g. the handler of an event or the condition of a `@case`.
 * @returns The text, its Unicode escapes replaced by their characters.
 */
export function readUnicodeEscapes(text: string): string {
  return text.includes('\\u') ? text.replace(UNICODE_ESCAPE, toCharacter) : text;
}

/**
 * Tells the character a Unicode escape stands for.
 *
 * @param escape - The escape, as written.
 * @param braced - The digits of an escape written between braces (`\u{69}`), `undefined` for one of four digits.
 * @param plain - The four digits of an escape written without braces, `undefined` for one between braces.
 * @returns The character, or the escape as written when it stands for none.
 */
function toCharacter(escape: string, braced: string | undefined, plain: string | undefined): string {
  const codePoint = parseInt(braced ?? plain!, 16);
  return codePoint > LAST_CODE_POINT ? escape : String.fromCodePoint(codePoint);
}
