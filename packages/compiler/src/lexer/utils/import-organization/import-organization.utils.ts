import { COMMENT_END, COMMENT_START } from '../../../costants/comment.costant';
import type { ImportInsertion } from '../../types/import-insertion.type';
import type { ImportOrganizationOptions } from '../../types/import-organization-options.type';
import type { ImportStatement } from '../../types/import-statement.type';
import { TokenType } from '../../types/token-type.enum';
import type { ImportToken } from '../../types/tokens/import-token.type';
import { findContentEnd, findContentStart } from '../chars/chars.utils';
import { lexImportHeader, readStatementEnd } from '../import-header/import-header.utils';

/**
 * The comments written on a line after the last `@import` statement, with the spaces before them.
 */
const SAME_LINE_COMMENTS = /^(?:[ \t]*<!--[\s\S]*?-->)+/;

/**
 * Writes the key identifying a specifier of an `@import` statement, to tell {@link organizeImports} the ones to remove.
 *
 * @example
 * toImportKey('./a', 'B as C');  // './a|B as C'
 *
 * @param path - The path of the module, as written.
 * @param specifier - The specifier as written between the braces: `Name`, or `Name as Alias`.
 * @returns The key.
 */
export function toImportKey(path: string, specifier: string): string {
  return `${path}|${specifier}`;
}

/**
 * Computes how to organize the `@import` statements of a template: the unused specifiers are removed, together with the
 * statements left without any, and the statements are merged and sorted. Every statement is written again in a regular
 * form (`@import { A, B } from './a';`, on several lines if it was), with the quote and the `;` of the one it comes from.
 * The comments written after a statement follow it, as written: they move with it, and go with it when it is removed.
 * A statement holding comments (`@import { A, <!-- B, --> C } from './a';`) is left as written while what it imports
 * does not change; written again, it is followed by its comments: none is ever dropped from a statement that stays.
 *
 * The header of the template is lexed as far as it can be, so that it works while the rest of the template does not compile.
 *
 * @param source - The source of the template.
 * @param options - What to do besides writing the statements again.
 * @returns The span of the statements and the text to write there, `undefined` if there is nothing to change.
 */
export function organizeImports(source: string, { unused, sort = false }: ImportOrganizationOptions = {}): ImportInsertion | undefined {
  const statements = readStatements(source);
  if (!statements.length) {
    return undefined;
  }

  const first = statements[0];
  const headerEnd = getHeaderEnd(statements);
  const newline = source.includes('\r\n') ? '\r\n' : '\n';

  let organized = statements
    .map(statement => ({ ...statement, specifiers: unused ? statement.specifiers.filter(specifier => !unused.has(toImportKey(statement.path, specifier))) : statement.specifiers }))
    .filter(statement => statement.specifiers.length);

  if (sort) {
    organized = sortStatements(mergeStatements(organized));
  }

  const text = organized.map(statement => writeStatement(statement, newline)).join(newline);
  const original = source.slice(first.start, headerEnd);
  if (text === original) {
    return undefined;
  }

  // Nothing is left of the header: the spaces following it go too, so that the template doesn't start with them
  const end = text ? headerEnd : headerEnd + findContentStart(source.slice(headerEnd));
  return { span: { start: first.start, end }, newText: text };
}

/**
 * Writes the `@import` statements of the header of a template again in a regular form (`@import { A, B } from './a';`, on
 * several lines if it was), with the quote and the `;` of each, without changing their order nor what they import. The
 * comments written between them, and on the line of the last one, are kept as written, and so is a statement holding
 * comments, whose regular form has no place for them.
 *
 * @param source - The source of the template, with `\n` line breaks.
 * @returns The offsets the header starts and ends at, and the text writing it, `undefined` if the template has no statements.
 */
export function formatImportHeader(source: string): { start: number, end: number, text: string } | undefined {
  const statements = readStatements(source);
  if (!statements.length) {
    return undefined;
  }

  return { start: statements[0].start, end: getHeaderEnd(statements), text: statements.map(statement => writeStatement(statement, '\n')).join('\n') };
}

/**
 * Reads the `@import` statements of the header of a template.
 *
 * @param source - The source of the template.
 * @returns The statements, in the order they are written in, those that cannot be lexed excluded.
 */
function readStatements(source: string): ImportStatement[] {
  const header = lexImportHeader(source);
  const statements = new Array<ImportStatement>();

  // The tokens of the specifiers of a statement come right before the one of its path
  let tokens = new Array<ImportToken>();
  for (let i = 0; i < header.tokens.length; i++) {
    const token = header.tokens[i];
    switch (token.type) {
      case TokenType.IMPORT:
        tokens.push(token);
        break;

      case TokenType.IMPORT_PATH: {
        const braceEnd = tokens[tokens.length - 1].span.end;
        const start = source.lastIndexOf('@import', tokens[0].span.start);
        // The lexer gives a specifier without the whitespace around it: nothing to trim, which would take a no-break space
        const specifiers = tokens.map(({ parts: [specifier] }) => specifier).filter(Boolean);
        const statement: ImportStatement = { ...readStatementEnd(source, token), start, path: token.parts[0], specifiers, lazy: tokens[0].lazy === true, multiline: source.slice(start, braceEnd).includes('\n'), comments: '' };
        // The lexer passes over a comment anywhere before the quote opening the path; in the path it is text
        const held = readHeldComments(source.slice(start, token.pathSpan.start));
        statements.push(held ? { ...statement, written: { text: source.slice(start, statement.end), specifiers: specifiers.join(), comments: held } } : statement);
        tokens = [];
        break;
      }

      default:
        tokens = [];
    }
  }

  // Only whitespace and comments separate the statements: the comments follow the statement they are written after
  for (let i = 0; i < statements.length; i++) {
    const next = statements[i + 1];
    const after = next ? source.slice(statements[i].end, next.start) : SAME_LINE_COMMENTS.exec(source.slice(statements[i].end))?.[0] ?? '';
    statements[i].comments = after.slice(0, findContentEnd(after));
  }

  return statements;
}

/**
 * Reads the comments an `@import` statement holds before its path: among its specifiers, around its braces and its
 * `from` keyword, where the lexer passes over them.
 *
 * @example
 * readHeldComments('@import { A, <!-- B, --> C } <!-- c --> from \'');  // ' <!-- B, --> <!-- c -->'
 *
 * @param head - The statement as written, up to the quote opening its path.
 * @returns The comments as written, each after a space; empty when the statement holds none.
 */
function readHeldComments(head: string): string {
  let comments = '';
  let start = head.indexOf(COMMENT_START);
  while (start !== -1) {
    // The lexer read the statement, so every comment it holds is closed
    const end = head.indexOf(COMMENT_END, start + COMMENT_START.length) + COMMENT_END.length;
    comments = `${comments} ${head.slice(start, end)}`;
    start = head.indexOf(COMMENT_START, end);
  }

  return comments;
}

/**
 * Returns the offset the header of a template ends at: after its last statement, and the comments on its line.
 *
 * @param statements - The statements of the header, at least one.
 * @returns The offset.
 */
function getHeaderEnd(statements: readonly ImportStatement[]): number {
  const last = statements[statements.length - 1];
  return last.end + last.comments.length;
}

/**
 * Merges the statements importing from the same module into the first of them, dropping the specifiers written twice.
 *
 * @param statements - The statements.
 * @returns The statements, one per module.
 */
function mergeStatements(statements: ImportStatement[]): ImportStatement[] {
  const merged = new Map<string, ImportStatement>();
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    // A lazy statement is never merged with one that is not: the modules would be imported differently
    const key = `${statement.lazy ? 'lazy:' : ''}${statement.path}`;
    const existing = merged.get(key);
    if (existing) {
      for (let j = 0; j < statement.specifiers.length; j++) {
        if (!existing.specifiers.includes(statement.specifiers[j])) {
          existing.specifiers.push(statement.specifiers[j]);
        }
      }

      // The comments of a statement merged into another one follow the one it is merged into, the ones it holds first
      existing.comments = `${existing.comments}${statement.written?.comments ?? ''}${statement.comments}`;
    } else {
      merged.set(key, { ...statement, specifiers: [...statement.specifiers] });
    }
  }

  return Array.from(merged.values());
}

/**
 * Sorts the statements by the path of their module, and their specifiers by name.
 *
 * @param statements - The statements.
 * @returns The sorted statements.
 */
function sortStatements(statements: ImportStatement[]): ImportStatement[] {
  return statements
    .map(statement => ({ ...statement, specifiers: [...statement.specifiers].sort(compareSpecifiers) }))
    .sort((first, second) => Number(first.path.startsWith('.')) - Number(second.path.startsWith('.')) || compareText(first.path, second.path));
}

/**
 * Compares two specifiers by the name they import, then by what is written.
 *
 * @param first - The first specifier.
 * @param second - The second specifier.
 * @returns A negative number if the first one comes first, a positive one if the second does.
 */
function compareSpecifiers(first: string, second: string): number {
  return compareText(first.split(' ')[0], second.split(' ')[0]) || compareText(first, second);
}

/**
 * Compares two texts ignoring the case.
 *
 * @param first - The first text.
 * @param second - The second text.
 * @returns A negative number if the first one comes first, a positive one if the second does.
 */
function compareText(first: string, second: string): number {
  const [lowerFirst, lowerSecond] = [first.toLowerCase(), second.toLowerCase()];
  return lowerFirst < lowerSecond ? -1 : lowerFirst > lowerSecond ? 1 : 0;
}

/**
 * Writes an `@import` statement, followed by the comments written after it.
 *
 * N.B. The regular form of a statement has no place for the comments it holds (`@import { A, <!-- B, --> C } from './a';`):
 * such a statement is written as it is while it imports what it did, and its comments follow it once it is written
 * again. Never drop them: a comment is the only trace of what the user commented out.
 *
 * @param statement - The statement.
 * @param newline - The line break of the template.
 * @returns The text of the statement.
 */
function writeStatement({ writtenPath, specifiers, lazy, quote, semicolon, multiline, comments, written }: ImportStatement, newline: string): string {
  if (written && written.specifiers === specifiers.join()) {
    return `${written.text}${comments}`;
  }

  const names = multiline ? `{${newline}  ${specifiers.join(`,${newline}  `)}${newline}}` : `{ ${specifiers.join(', ')} }`;
  return `@import ${lazy ? 'lazy ' : ''}${names} from ${quote}${writtenPath}${quote}${semicolon}${written?.comments ?? ''}${comments}`;
}
