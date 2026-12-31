/**
 * A control character but the tab and the line break, the one of Windows included.
 */
const CONTROL = /(?![\t\n]|\r\n)\p{Cc}/gu;

/**
 * Writes the control characters of a text as escapes (`\\u001b`), so that a terminal prints them. The messages quote what
 * others wrote (the translation of a catalog, the manifest of a library), where one printed as it is would have the
 * terminal run what follows it: change the title, clear the screen, write over the lines before.
 *
 * @param text - The text.
 * @returns The text to print.
 */
export function escapeControls(text: string): string {
  return text.replace(CONTROL, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
