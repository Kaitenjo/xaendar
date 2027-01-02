import { escapeControls } from '@xaendar/internals';
import { existsSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { CatalogEntry } from '../../types/catalog-entry.type';
import type { I18nMissing } from '../../types/i18n-missing.type';
import type { I18nProblem } from '../../types/i18n-problem.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import type { LocaleReport } from '../../types/locale-report.type';
import type { LocatedMessage } from '../../types/located-message.type';
import { getLine } from '../source-position/source-position.utils';
import { I18nCommandError } from '../i18n-tools/i18n-tools.utils';

/**
 * Orders two ids by their code units: the order of the catalogs, the same whatever the language of the system.
 *
 * @param a - An id.
 * @param b - Another one.
 * @returns A negative number when `a` comes first.
 */
function compareIds(a: string, b: string): number {
  return a < b ? -1 : 1;
}

/**
 * Gives the path of a file relative to the project, with forward slashes, as the problems and the messages name it.
 *
 * @param dir - The folder of the project.
 * @param path - The absolute path of the file.
 * @returns The path.
 */
export function toProjectPath(dir: string, path: string): string {
  return relative(dir, path).replaceAll('\\', '/');
}

/**
 * Builds the source catalog of a project: one entry for each id, sorted by id. The same id written in several places with the
 * same message is one entry that lists the places; of the ids that different messages share (a problem the extraction
 * reports) the first message is kept.
 *
 * @param messages - The messages of the project, in the order they are written.
 * @returns The entries by id.
 */
export function buildSourceCatalog(messages: readonly LocatedMessage[]): Map<string, CatalogEntry> {
  const entries = new Map<string, CatalogEntry & { description?: string, locations: string[] }>();
  for (let i = 0; i < messages.length; i++) {
    const { message, file, line } = messages[i];
    const entry = entries.get(message.id) ?? { text: message.text, meaning: message.meaning, description: message.description, placeholders: message.placeholders, locations: [] };
    entry.description ??= message.description;
    const location = `${file}:${line}`;
    if (!entry.locations.includes(location)) {
      entry.locations.push(location);
    }

    entries.set(message.id, entry);
  }

  return new Map([...entries].sort(([a], [b]) => compareIds(a, b)));
}

/**
 * Writes a catalog as the files hold it: a JSON object of the id of each message and its text, sorted by id, indented, with a
 * line break at the end, so that two extractions of the same project give the same bytes.
 *
 * @param entries - The text of each message by its id.
 * @returns The content of the file.
 */
export function serializeCatalog(entries: ReadonlyMap<string, string>): string {
  return `${JSON.stringify(Object.fromEntries([...entries].sort(([a], [b]) => compareIds(a, b))), null, 2)}\n`;
}

/**
 * Reads the catalog of a language: a JSON object of the id of each message and its translation. A file that does not exist
 * is an empty catalog (nothing is translated yet).
 *
 * @param path - The absolute path of the file.
 * @param dir - The folder of the project.
 * @returns The translations by id, and the text of the file, empty when it does not exist.
 * @throws An {@link I18nCommandError} when the file cannot be read as JSON or is not an object of strings.
 */
export function readCatalog(path: string, dir: string): { entries: Map<string, string>, text: string } {
  if (!existsSync(path)) {
    return { entries: new Map(), text: '' };
  }

  const file = toProjectPath(dir, path);
  const text = readFileSync(path, 'utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new I18nCommandError(`Cannot read ${file}: ${escapeControls((error as Error).message)}`, { cause: error });
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new I18nCommandError(`${file} is not a catalog: expected a JSON object of the id of each message and its translation, as { "home.title": "Ciao" }.`);
  }

  const entries = new Map<string, string>();
  for (const [id, translation] of Object.entries(parsed)) {
    if (typeof translation !== 'string') {
      throw new I18nCommandError(`${file} is not a catalog: the translation of "${escapeControls(id)}" is not a string, as { "home.title": "Ciao" } has.`);
    }

    entries.set(id, translation);
  }

  return { entries, text };
}

/**
 * Reads the translations of a language from its catalogs: for each message, the first text that is not empty.
 *
 * @param paths - The absolute paths of the files of the language, its own first.
 * @param dir - The folder of the project.
 * @returns The translations, by id of message.
 * @throws An {@link I18nCommandError} when a file cannot be read (see {@link readCatalog}).
 */
export function readTranslations(paths: readonly string[], dir: string): Record<string, string> {
  const translations = new Map<string, string>();
  for (let i = 0; i < paths.length; i++) {
    for (const [id, text] of readCatalog(paths[i], dir).entries) {
      if (!translations.get(id)) {
        translations.set(id, text);
      }
    }
  }

  return Object.fromEntries(translations);
}

/**
 * Finds the line of the key of a message in the text of a catalog.
 *
 * @param text - The text of the file.
 * @param id - The id of the message.
 * @returns The line, from 1, `undefined` when the text holds no such key.
 */
export function findKeyLine(text: string, id: string): number | undefined {
  const key = JSON.stringify(id);
  for (let index = text.indexOf(key); index !== -1; index = text.indexOf(key, index + 1)) {
    let next = index + key.length;
    while (text[next] === ' ' || text[next] === '\t' || text[next] === '\n' || text[next] === '\r') {
      next++;
    }

    if (text[next] === ':') {
      return getLine(text, index);
    }
  }

  return undefined;
}

/**
 * Checks the translations of a language against the messages of the project: what has none (a problem as `missing` says),
 * what is no longer in the project nor in the libraries of its workspace (a warning), and what is not a valid translation of
 * its message (an error, whatever `missing` says).
 *
 * @param source - The source catalog.
 * @param libraryIds - The ids of the messages of the libraries, whose translations are in use but not checked.
 * @param catalog - The translations by id.
 * @param file - The catalog, relative to the project.
 * @param text - The text of the file, which the lines of the problems are read from.
 * @param missing - What a message with no translation is.
 * @param tools - The tools of the messages.
 * @param inherited - The ids the other catalogs of the language translate, which are not missing here.
 * @returns The problems, and the counts.
 */
export function checkLocale(source: ReadonlyMap<string, CatalogEntry>, libraryIds: ReadonlySet<string>, catalog: ReadonlyMap<string, string>, file: string, text: string, missing: I18nMissing, tools: I18nTools, inherited: ReadonlySet<string> = new Set()): LocaleReport {
  const problems = new Array<I18nProblem>();
  const report = { problems, translated: 0, inherited: 0, missing: 0, invalid: 0, unused: new Array<string>() };
  for (const [id, { text: message }] of source) {
    const translation = catalog.get(id);
    if (!translation) {
      if (inherited.has(id)) {
        report.inherited++;
        continue;
      }

      report.missing++;
      if (missing !== 'ignore') {
        problems.push({ file, severity: missing === 'error' ? 'error' : 'warning', message: `No translation of "${id}": ${message}` });
      }

      continue;
    }

    const found = tools.checkTranslation(message, translation);
    if (found.length) {
      report.invalid++;
    } else {
      report.translated++;
    }

    for (const { kind, message: detail, column } of found) {
      problems.push({ file, line: findKeyLine(text, id), severity: 'error', message: `The translation of "${id}" is not valid (${kind}${column === undefined ? '' : `, column ${column}`}): ${detail}` });
    }
  }

  for (const id of catalog.keys()) {
    if (!source.has(id) && !libraryIds.has(id)) {
      report.unused.push(id);
      problems.push({ file, line: findKeyLine(text, id), severity: 'warning', message: `"${id}" is no longer a message of the project: remove it, or run xd extract-i18n --clean` });
    }
  }

  return report;
}
