/**
 * Gives the line of an offset of a text.
 *
 * @param text - The text.
 * @param offset - The offset, from 0.
 * @returns The line, from 1.
 */
export function getLine(text: string, offset: number): number {
  let line = 1;
  for (let index = text.indexOf('\n'); index !== -1 && index < offset; index = text.indexOf('\n', index + 1)) {
    line++;
  }

  return line;
}
