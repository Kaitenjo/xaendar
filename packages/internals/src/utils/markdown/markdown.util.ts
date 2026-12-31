/**
 * Writes a text in a code span, whatever it holds: no backtick and no line break of it ends the span. The editor shows the
 * names and the values of a project in markdown, and what others wrote must stay a text there: an image loads from its site
 * as soon as it shows, a link opens.
 *
 * @example
 * toCodeSpan('a`b'); // '`` a`b ``'
 *
 * @param text - The text.
 * @returns The markdown.
 */
export function toCodeSpan(text: string): string {
  const ticks = writeTicks(text, 1);
  // The spaces are of the span, not of its text: they part its backticks from the ones of the text
  const space = ticks.length > 1 ? ' ' : '';
  // Without a content there would be no span, and its backticks would open the one of what follows
  return `${ticks}${space}${text.replace(/[\r\n]+/g, ' ') || ' '}${space}${ticks}`;
}

/**
 * Writes a text in a code block, with a fence no line of the text ends.
 *
 * @param text - The text.
 * @param language - The language it is colored as.
 * @returns The markdown.
 */
export function toCodeBlock(text: string, language: string): string {
  const ticks = writeTicks(text, 3);
  return `${ticks}${language}\n${text}\n${ticks}`;
}

/**
 * Writes a prose as it is: none of its characters makes an image, a link, an element or a code span.
 *
 * @param text - The text.
 * @returns The markdown.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_[\]<>&~|]/g, '\\$&');
}

/**
 * Writes the backticks around a text: more than the ones of its longest run, which would close them otherwise.
 *
 * @param text - The text.
 * @param fewest - The fewest backticks.
 * @returns The backticks.
 */
function writeTicks(text: string, fewest: number): string {
  let count = fewest;
  for (const [run] of text.matchAll(/`+/g)) {
    count = Math.max(count, run.length + 1);
  }

  return '`'.repeat(count);
}
