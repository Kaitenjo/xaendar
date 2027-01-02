import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { I18nProblem } from '../../types/i18n-problem.type';
import type { I18nTools } from '../../types/i18n-tools.type';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import type { XliffUnit } from '@xaendar/i18n/compiler';
import { buildSourceCatalog, checkLocale, readCatalog, readTranslations, serializeCatalog, toProjectPath } from '../i18n-catalog/i18n-catalog.utils';
import { extractProjectMessages } from '../i18n-extraction/i18n-extraction.utils';
import { formatProblem } from '../i18n-problem/i18n-problem.utils';

/**
 * The options of `xd extract-i18n`.
 */
export type ExtractI18nOptions = {
  /**
   * The format the translations are exchanged in: the catalogs are always JSON, `xliff` also writes one XLIFF 2.0 file for each
   * language.
   */
  readonly format: 'json' | 'xliff';
  /**
   * Write nothing, and fail when something is wrong or a file is not what the extraction would write.
   */
  readonly check: boolean;
  /**
   * Remove from the catalogs of the languages the translations of the messages neither the project nor the libraries of its
   * workspace have any more.
   */
  readonly clean: boolean;
};

/**
 * Gives the path of the XLIFF file written beside a catalog: the same name with `.xlf` in place of `.json`.
 *
 * @param catalog - The path of the catalog.
 * @returns The path of the XLIFF file.
 */
export function toXliffPath(catalog: string): string {
  return `${catalog.slice(0, -'.json'.length)}.xlf`;
}

/**
 * Writes a file the extraction produces, or, when only checking, tells whether it would change.
 *
 * @param path - The absolute path of the file.
 * @param content - What it must hold.
 * @param check - Whether to write nothing.
 * @returns `unchanged` when the file holds the content already, `written`, or `stale` when it differs and nothing is written.
 */
function syncFile(path: string, content: string, check: boolean): 'unchanged' | 'written' | 'stale' {
  if (existsSync(path) && readFileSync(path, 'utf-8') === content) {
    return 'unchanged';
  }

  if (check) {
    return 'stale';
  }

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  return 'written';
}

/**
 * Runs `xd extract-i18n`: extracts the messages of the project into its source catalog, checks the translations of each
 * language, in each of its catalogs, and, as asked, exchanges them in XLIFF and removes the ones no longer used. The
 * problems and a summary are printed; nothing is written when a template or a module cannot be read or an id is shared by different messages, since the catalog
 * would miss messages and `clean` remove their translations.
 *
 * @param config - The `i18n` section of the project.
 * @param project - The `compilerExtensions` and the `libs` of its `xaendar.json`.
 * @param options - The options of the command.
 * @param tools - The tools of the messages of the project.
 * @returns Whether it succeeded: no error, and with `check` every file as the extraction would write it.
 * @throws An `I18nCommandError` when a catalog cannot be read or the compiler extensions cannot be loaded.
 */
export async function extractI18n(config: I18nConfig, project: Pick<XaendarConfig, 'compilerExtensions' | 'libs'>, options: ExtractI18nOptions, tools: I18nTools): Promise<boolean> {
  const { dir } = config;
  const extraction = await extractProjectMessages(dir, project, tools);
  const problems: I18nProblem[] = [...extraction.problems];
  const summary = new Array<string>();
  if (!problems.some(({ severity }) => severity === 'error')) {
    const source = buildSourceCatalog(extraction.messages);
    const sourceMessages = new Map([...source].map(([id, { text }]) => [id, text]));
    const sourceFile = toProjectPath(dir, config.source);
    const report = (path: string, content: string, hint: string): void => {
      const status = syncFile(path, content, options.check);
      const file = toProjectPath(dir, path);
      if (status === 'stale') {
        problems.push({ file, severity: 'error', message: `Out of date: ${hint}` });
      } else {
        summary.push(status === 'written' ? `Wrote ${file}` : `${file} is up to date`);
      }
    };

    summary.push(`${source.size} messages in ${extraction.templates} templates and ${extraction.modules} modules`);
    report(config.source, serializeCatalog(sourceMessages), 'run xd extract-i18n to update it');
    const clean = (path: string, entries: ReadonlyMap<string, string>, unused: readonly string[]): void => {
      if (options.clean && unused.length) {
        const kept = new Map([...entries].filter(([id]) => !unused.includes(id)));
        report(path, serializeCatalog(kept), `it holds ${unused.length} messages the project no longer has, which xd extract-i18n --clean removes`);
      }
    };
    for (const [locale, [path, ...others]] of Object.entries(config.locales)) {
      const { entries, text } = readCatalog(path, dir);
      const inherited = new Set(Object.entries(readTranslations(others, dir)).filter(([, translation]) => translation).map(([id]) => id));
      const checked = checkLocale(source, extraction.libraryIds, entries, toProjectPath(dir, path), text, config.missing, tools, inherited);
      problems.push(...checked.problems);
      summary.push(`${locale}: ${checked.translated} translated, ${others.length ? `${checked.inherited} from other files, ` : ''}${checked.missing} missing, ${checked.invalid} invalid, ${checked.unused.length} unused`);
      clean(path, entries, checked.unused);

      if (options.format === 'xliff') {
        const units: XliffUnit[] = [...source].map(([id, entry]) => {
          const translation = entries.get(id);
          const valid = !!translation && !tools.checkTranslation(entry.text, translation).length;
          return { id, source: entry.text, target: valid ? translation : undefined, meaning: entry.meaning, description: entry.description, locations: entry.locations, placeholders: entry.placeholders };
        });
        report(toXliffPath(path), tools.toXliff(units, { sourceLocale: config.sourceLocale, targetLocale: locale, original: sourceFile }), 'run xd extract-i18n --format xliff to update it');
      }
    }

    // The files that are the one of no language: nothing is missing there, since each language tells what it lacks
    const own = new Set(Object.values(config.locales).map(([path]) => path));
    const shared = new Set(Object.values(config.locales).flat().filter(path => !own.has(path)));
    for (const path of shared) {
      const file = toProjectPath(dir, path);
      const { entries, text } = readCatalog(path, dir);
      const checked = checkLocale(source, extraction.libraryIds, entries, file, text, 'ignore', tools);
      problems.push(...checked.problems);
      summary.push(`${file}: ${checked.translated} translated, ${checked.invalid} invalid, ${checked.unused.length} unused`);
      clean(path, entries, checked.unused);
    }
  }

  const ok = !problems.some(({ severity }) => severity === 'error');
  for (const problem of problems) {
    (problem.severity === 'error' ? console.error : console.warn)(formatProblem(problem));
  }

  for (const line of summary) {
    console.log(line);
  }

  if (!ok) {
    const errors = problems.filter(({ severity }) => severity === 'error').length;
    console.error(`✖  ${errors} ${errors === 1 ? 'error' : 'errors'}${extraction.problems.some(({ severity }) => severity === 'error') ? ': nothing was written, since the catalog would miss messages' : ''}`);
  }

  return ok;
}
