import { ExpressionScanner } from '../../../models/expression-scanner/expression-scanner.model';

/**
 * The line breaks TypeScript counts.
 */
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * Writes a statement of the shim on one line, the only one a `// @ts-ignore` before it covers: the expressions of a
 * template can take several. The comments are blanked out, since a line comment would take in what follows it, and the
 * line breaks become spaces, so that the mappings of the statement still hold.
 *
 * @param text - The statement.
 * @returns The statement, as long as before.
 */
export function toSingleLine(text: string): string {
  return LINE_BREAK.test(text) ? blankComments(text).split(LINE_BREAK).join(' ') : text;
}

/**
 * Blanks out the comments of a code, keeping its line breaks, so that its length and its lines do not change.
 *
 * @param text - The code.
 * @param types - Whether the code is a type.
 * @returns The text, its comments replaced with spaces.
 */
export function blankComments(text: string, types = false): string {
  const scanner = new ExpressionScanner(types);
  let blanked = '';
  let start = 0;
  let commentStart = -1;
  for (let i = 0; i < text.length; i++) {
    scanner.read(text, i);
    if (commentStart === -1 && scanner.isComment) {
      // The comment starts at the `/` before the character opening it
      commentStart = i - 1;
    } else if (commentStart !== -1 && !scanner.isComment) {
      blanked = `${blanked}${text.slice(start, commentStart)}${blank(text.slice(commentStart, i + 1))}`;
      start = i + 1;
      commentStart = -1;
    }
  }

  return commentStart === -1
    ? `${blanked}${text.slice(start)}`
    : `${blanked}${text.slice(start, commentStart)}${blank(text.slice(commentStart))}`;
}

/**
 * Replaces the characters of a comment with spaces, but for its line breaks.
 *
 * @param comment - The text of the comment.
 * @returns The blank text.
 */
function blank(comment: string): string {
  let blanked = '';
  // By code unit, as TypeScript counts the columns: a character outside of the BMP is two spaces
  for (let i = 0; i < comment.length; i++) {
    blanked = `${blanked}${LINE_BREAK.test(comment[i]) ? comment[i] : ' '}`;
  }

  return blanked;
}
