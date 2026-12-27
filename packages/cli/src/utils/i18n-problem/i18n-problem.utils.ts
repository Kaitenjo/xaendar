import type { I18nProblem } from '../../types/i18n-problem.type';
import { getLine } from '../source-position/source-position.utils';

/**
 * A control character but the tab and the line break: in the texts of a catalog a translator wrote, one printed as it is
 * would have the terminal run what follows it (an escape changing colors, the title, the clipboard).
 */
const CONTROL = /(?![\t\n])\p{Cc}/gu;

/**
 * Writes the control characters of a text as escapes (`\\u001b`), so that a terminal prints them.
 *
 * @param text - The text, which may quote a catalog.
 * @returns The text to print.
 */
export function escapeControls(text: string): string {
  return text.replace(CONTROL, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

/**
 * Writes a problem as a line: the file and its line first, as the compilers do, then its severity and what is wrong,
 * its control characters written as escapes (see `escapeControls`).
 *
 * @example
 * formatProblem({ file: 'src/home.xd.component.html', line: 3, severity: 'error', message: 'The id "a" is used twice' });
 * // 'src/home.xd.component.html:3: error: The id "a" is used twice'
 *
 * @param problem - The problem.
 * @returns The line.
 */
export function formatProblem({ file, line, severity, message }: I18nProblem): string {
  return escapeControls(`${file}${line === undefined ? '' : `:${line}`}: ${severity}: ${message}`);
}

/**
 * Turns what the reading of a file threw into a problem of the file: the error of a template carries its span (`span` and
 * `detail`), and the one of a module the span of what is wrong as `cause`, which tell the line.
 *
 * @param error - What was thrown.
 * @param file - The file, relative to the project.
 * @param text - The text of the file the error is about, whose offsets the span holds.
 * @returns The problem, an error.
 */
export function describeFileError(error: unknown, file: string, text: string): I18nProblem {
  const { message, cause, span, detail } = (error instanceof Error ? error : new Error(String(error))) as Error & { span?: { start?: unknown }, detail?: unknown };
  const at = [span, cause].find((value): value is { start: number } => typeof (value as { start?: unknown } | undefined)?.start === 'number');
  return { file, line: at && getLine(text, at.start), severity: 'error', message: typeof detail === 'string' ? detail : message };
}
