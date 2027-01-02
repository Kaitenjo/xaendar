import { existsSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import type { ProjectI18n } from '../../types/project-i18n.type';
import { readProjectFile } from '../project-file/project-file.utils';

/**
 * What `missing` can be.
 */
const MISSING = ['error', 'warning', 'ignore'];

/**
 * The keys the `i18n` section may hold.
 */
const KEYS = ['sourceLocale', 'locales', 'source', 'missing', 'mode', 'url'];

/**
 * What `mode` can be.
 */
const MODES = ['build', 'runtime'];

/**
 * What `url` can be, with the mode `runtime`.
 */
const URLS = ['prefix', 'none'];

/**
 * What was read of each `xaendar.json`, keyed by its path, with the time it was changed.
 */
const cache = new Map<string, { mtimeMs: number, project: ProjectI18n | undefined }>();

/**
 * Reads the internationalization of the project holding a template, from the `i18n` section of the nearest `xaendar.json`,
 * walking up from its folder. The file is read again when it changes (its time), never twice otherwise: the editor asks for
 * it on every analysis.
 *
 * It checks what `xd` checks of the section, and answers `undefined` for a section that is not right (the CLI says what is
 * wrong when it runs): the editor reads what it can use, and says nothing of the rest. It never throws.
 *
 * @example
 * readProjectI18n('/work/app/src/home/home.xd.component.html');
 * // { sourceLocale: 'en', source: '/work/app/locale/messages.en.json', locales: { it: ['/work/app/locale/messages.it.json'] }, missing: 'warning', mode: 'build', url: 'prefix' }
 *
 * @param templatePath - The absolute path of the template.
 * @returns The configuration, `undefined` when no `xaendar.json` holds the template, it has no `i18n` section or the section
 *   is not right.
 */
export function readProjectI18n(templatePath: string): ProjectI18n | undefined {
  const path = findConfigPath(dirname(templatePath));
  if (!path) {
    return undefined;
  }

  try {
    const stats = statSync(path);
    const { mtimeMs } = stats;
    const cached = cache.get(path);
    if (cached?.mtimeMs === mtimeMs) {
      return cached.project;
    }

    const project = resolveSection(JSON.parse(readProjectFile(path, stats)), dirname(path));
    cache.set(path, { mtimeMs, project });
    return project;
  } catch {
    // The file went away or is not JSON: the project of the next change
    cache.delete(path);
    return undefined;
  }
}

/**
 * Finds the nearest `xaendar.json`, walking up from a folder to the root of the file system.
 *
 * @param dir - The absolute path of the folder to start from.
 * @returns The path of the file, `undefined` if none is found.
 */
function findConfigPath(dir: string): string | undefined {
  while (true) {
    const candidate = resolve(dir, 'xaendar.json');
    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = dirname(dir);
    if (parent === dir) {
      return undefined;
    }

    dir = parent;
  }
}

/**
 * Writes a tag of a language in its canonical form (`pt-br` is `pt-BR`).
 *
 * @param tag - The tag.
 * @returns The canonical tag, `undefined` when it is not a valid BCP 47 tag.
 */
function canonicalize(tag: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

/**
 * Tells whether a value is the path of a catalog inside a folder: a JSON file that does not leave it.
 *
 * @param dir - The folder.
 * @param value - The value.
 * @returns `true` for a relative path ending with `.json` that stays inside the folder.
 */
function isCatalogPath(dir: string, value: unknown): value is string {
  if (typeof value !== 'string' || value.length <= '.json'.length || !value.endsWith('.json') || isAbsolute(value)) {
    return false;
  }

  // Absolute from one drive of Windows to another, where `D:messages.json` leads
  const inside = relative(dir, resolve(dir, value));
  return !isAbsolute(inside) && !inside.split(/[\\/]/).includes('..');
}

/**
 * Reads the `i18n` section of a parsed `xaendar.json`.
 *
 * @param config - The parsed file.
 * @param dir - The folder of the file.
 * @returns The configuration, `undefined` when the file has no section or it is not right.
 */
function resolveSection(config: unknown, dir: string): ProjectI18n | undefined {
  const section = typeof config === 'object' && config !== null ? (config as Record<string, unknown>)['i18n'] : undefined;
  if (typeof section !== 'object' || section === null || Array.isArray(section) || Object.keys(section).some(key => !KEYS.includes(key))) {
    return undefined;
  }

  const { sourceLocale: written, locales: writtenLocales = {}, source: writtenSource, missing = 'warning', mode = 'build', url } = section as Record<string, unknown>;
  const sourceLocale = typeof written === 'string' ? canonicalize(written) : undefined;
  if (sourceLocale === undefined || !MISSING.includes(missing as string) || typeof writtenLocales !== 'object' || writtenLocales === null || Array.isArray(writtenLocales)) {
    return undefined;
  }

  if (!MODES.includes(mode as string) || (url !== undefined && (mode !== 'runtime' || !URLS.includes(url as string)))) {
    return undefined;
  }

  const source = writtenSource ?? `locale/messages.${sourceLocale}.json`;
  if (!isCatalogPath(dir, source)) {
    return undefined;
  }

  const sourcePath = resolve(dir, source);
  const files = new Set([sourcePath]);
  const locales: Record<string, readonly string[]> = {};
  for (const [tag, written] of Object.entries(writtenLocales)) {
    const locale = canonicalize(tag);
    const paths: unknown[] = Array.isArray(written) ? written : [written];
    if (locale === undefined || locale === sourceLocale || Object.hasOwn(locales, locale) || !paths.length || !paths.every(path => isCatalogPath(dir, path))) {
      return undefined;
    }

    // The first file is the one of the language, the others may be shared
    const catalogs = paths.map(path => resolve(dir, path));
    if (files.has(catalogs[0]) || catalogs.includes(sourcePath) || new Set(catalogs).size !== catalogs.length) {
      return undefined;
    }

    files.add(catalogs[0]);
    locales[locale] = catalogs;
  }

  return {
    sourceLocale,
    source: sourcePath,
    locales,
    missing: missing as ProjectI18n['missing'],
    mode: mode as ProjectI18n['mode'],
    url: (url ?? 'prefix') as ProjectI18n['url']
  };
}
