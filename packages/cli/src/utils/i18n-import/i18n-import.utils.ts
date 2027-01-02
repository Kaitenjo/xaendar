import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { I18nProblem } from '../../types/i18n-problem.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import { readCatalog, serializeCatalog, toProjectPath } from '../i18n-catalog/i18n-catalog.utils';
import { canonicalizeLocale } from '../i18n-config/i18n-config.utils';
import { formatProblem } from '../i18n-problem/i18n-problem.utils';
import { I18nCommandError } from '../i18n-tools/i18n-tools.utils';

/**
 * The options of `xd import-i18n`.
 */
export type ImportI18nOptions = {
  /**
   * The language the translations of the files are for, in place of the `trgLang` each file tells.
   */
  readonly locale?: string;
};

/**
 * Runs `xd import-i18n`: merges the translations of XLIFF 2.0 files into the catalogs of the languages they are for. The
 * language is the `trgLang` of the file, or the one given; it must be one of the project. Only the messages of the source
 * catalog (the one `xd extract-i18n` wrote) are imported: an id it does not hold is reported and skipped, and so is a unit with
 * no translation. A translation is checked against the message of the source catalog, as the extraction checks them, and one
 * that is not valid is reported and not imported (an error, so is a unit or a file that cannot be read); a unit whose source is
 * not the message of the catalog any more is a warning. A catalog is written, sorted, only when it gained a translation; of a
 * language with several, the first.
 *
 * @param config - The `i18n` section of the project.
 * @param files - The XLIFF files, absolute or relative to the working directory.
 * @param options - The options of the command.
 * @param tools - The tools of the messages of the project.
 * @returns Whether every file was read and every translation imported.
 * @throws An {@link I18nCommandError} when the source catalog does not exist, or the language is not the project's.
 */
export function importI18n(config: I18nConfig, files: readonly string[], options: ImportI18nOptions, tools: I18nTools): boolean {
  const { dir } = config;
  const source = readCatalog(config.source, dir).entries;
  if (!source.size) {
    throw new I18nCommandError(`${toProjectPath(dir, config.source)} holds no message: run xd extract-i18n first, which writes the messages the translations are for.`);
  }

  const forced = options.locale === undefined ? undefined : canonicalizeLocale(options.locale);
  if (options.locale !== undefined && forced === undefined) {
    throw new I18nCommandError(`"${options.locale}" is not a language tag: write it as "it" or "pt-BR".`);
  }

  const problems = new Array<I18nProblem>();
  const catalogs = new Map<string, Map<string, string>>();
  const changed = new Set<string>();
  let imported = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const name = toProjectPath(dir, file);
    let document: ReturnType<I18nTools['fromXliff']>;
    try {
      document = tools.fromXliff(readFileSync(file, 'utf-8'));
    } catch (error) {
      problems.push({ file: name, severity: 'error', message: (error as Error).message });
      continue;
    }

    const tag = forced ?? (document.targetLocale === undefined ? undefined : canonicalizeLocale(document.targetLocale));
    if (tag === undefined || !Object.hasOwn(config.locales, tag)) {
      problems.push({ file: name, severity: 'error', message: tag === undefined ? 'The file has no valid trgLang to tell its language: give it with --locale, as --locale it' : `"${tag}" is not one of the languages of the project (${Object.keys(config.locales).join(', ') || 'none'}): add it to i18n.locales of xaendar.json, or give another language with --locale` });
      continue;
    }

    problems.push(...document.problems.map((message): I18nProblem => ({ file: name, severity: 'error', message })));
    const catalog = catalogs.get(tag) ?? readCatalog(config.locales[tag][0], dir).entries;
    catalogs.set(tag, catalog);
    for (const { id, source: unitSource, target } of document.units) {
      if (!source.has(id)) {
        problems.push({ file: name, severity: 'warning', message: `"${id}" is not a message of the project: skipped` });
      } else if (target) {
        const message = source.get(id)!;
        const found = tools.checkTranslation(message, target);
        if (found.length) {
          problems.push(...found.map(({ kind, message: detail }): I18nProblem => ({ file: name, severity: 'error', message: `The translation of "${id}" is not valid (${kind}): ${detail}` })));
        } else {
          if (catalog.get(id) !== target) {
            catalog.set(id, target);
            changed.add(tag);
          }

          imported++;
          if (unitSource !== message) {
            problems.push({ file: name, severity: 'warning', message: `The source of "${id}" is no longer "${unitSource}" but "${message}": check the translation` });
          }
        }
      }
    }
  }

  const written = new Array<string>();
  for (const tag of changed) {
    const [path] = config.locales[tag];
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, serializeCatalog(catalogs.get(tag)!));
    written.push(toProjectPath(dir, path));
  }

  const ok = !problems.some(({ severity }) => severity === 'error');
  for (const problem of problems) {
    (problem.severity === 'error' ? console.error : console.warn)(formatProblem(problem));
  }

  console.log(`Imported ${imported} translations${written.length ? ` into ${written.join(', ')}` : ''}`);
  return ok;
}
