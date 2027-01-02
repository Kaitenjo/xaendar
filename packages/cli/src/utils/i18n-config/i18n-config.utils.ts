import { isAbsolute, resolve } from 'node:path';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { XaendarI18nConfig } from '../../types/xaendar-i18n-config.type';
import { isInside } from '../directory/directory.utils';

/**
 * Writes a tag of a language in its canonical form (`pt-br` is `pt-BR`).
 *
 * @param tag - The tag.
 * @returns The canonical tag, `undefined` when it is not a valid BCP 47 tag.
 */
export function canonicalizeLocale(tag: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
}

/**
 * Gives the path of the catalog of the messages of a project when its `xaendar.json` names none.
 *
 * @param sourceLocale - The language of the messages.
 * @returns The path, relative to the folder of the project.
 */
export function getDefaultSourcePath(sourceLocale: string): string {
  return `locale/messages.${sourceLocale}.json`;
}

/**
 * Tells whether a path is one of a catalog: a JSON file, so that no command writes over another kind of file.
 *
 * @param value - The value.
 * @returns `true` for a string that is not empty and ends with `.json`.
 */
export function isCatalogPath(value: unknown): value is string {
  return typeof value === 'string' && value.length > '.json'.length && value.endsWith('.json');
}

/**
 * Gives the catalogs of a language as a list.
 *
 * @param written - The path of its catalog, or the list of them, as `locales` holds it.
 * @returns The paths, the one of the language first.
 */
function toPaths(written: string | readonly string[]): readonly string[] {
  return typeof written === 'string' ? [written] : written;
}

/**
 * Looks for what is wrong in the `i18n` section of a `xaendar.json` whose fields hold values of their types (see
 * `validateXaendarConfig`): a tag that is not valid, the source language among the translated ones, a language twice
 * (`it` and `IT` are one), a path outside of the folder of the project, two languages with the same first file, a list
 * naming a file twice or the source catalog, a `url` without the mode `runtime`, the only one that reads it.
 *
 * @param i18n - The section.
 * @param dir - The folder of the file.
 * @returns The field and what it must be, `undefined` when the section is right.
 */
export function findI18nConfigProblem(i18n: XaendarI18nConfig, dir: string): { field: string, expected: string } | undefined {
  if (i18n.url !== undefined && i18n.mode !== 'runtime') {
    return { field: 'i18n.url', expected: 'left out unless i18n.mode is "runtime": the builds of each language are always served below its prefix' };
  }

  const sourceLocale = canonicalizeLocale(i18n.sourceLocale);
  const source = i18n.source ?? getDefaultSourcePath(sourceLocale!);
  if (isAbsolute(source) || !isInside(resolve(dir, source), dir)) {
    return { field: 'i18n.source', expected: `a path inside the folder of the project, as "locale/messages.${sourceLocale}.json", not "${source}"` };
  }

  const files = new Map<string, string>([[resolve(dir, source), 'i18n.source']]);
  const seen = new Map<string, string>();
  const entries = Object.entries(i18n.locales ?? {});
  for (let i = 0; i < entries.length; i++) {
    const [tag, written] = entries[i];
    const field = `i18n.locales[${JSON.stringify(tag)}]`;
    const locale = canonicalizeLocale(tag);
    if (locale === undefined) {
      return { field, expected: `a key that is a BCP 47 language tag, as "it" or "pt-BR", not "${tag}"` };
    }

    if (locale === sourceLocale) {
      return { field, expected: `a language other than the source one, "${locale}": its messages are the ones of the code, written to i18n.source` };
    }

    if (seen.has(locale)) {
      return { field, expected: `a language written once, "${locale}" is also ${seen.get(locale)}` };
    }

    const paths = toPaths(written);
    const outside = paths.find(path => isAbsolute(path) || !isInside(resolve(dir, path), dir));
    if (outside !== undefined) {
      return { field, expected: `a path inside the folder of the project, as "locale/messages.${locale}.json", not "${outside}"` };
    }

    const [file, ...others] = paths.map(path => resolve(dir, path));
    if (files.has(file)) {
      return { field, expected: `a ${others.length ? 'first ' : ''}file of its own, "${paths[0]}" is the one of ${files.get(file)}` };
    }

    // The files after the first may be shared by other languages, or be the first of one
    const wrong = others.findIndex((other, index) => other === resolve(dir, source) || other === file || others.indexOf(other) !== index);
    if (wrong !== -1) {
      return { field, expected: `a list of files each written once, without the one of i18n.source, not "${paths[wrong + 1]}"` };
    }

    seen.set(locale, field);
    files.set(file, field);
  }

  return undefined;
}

/**
 * Reads the `i18n` section of a `xaendar.json` checked by `validateXaendarConfig`: the tags in their canonical form, the
 * paths absolute, the defaults filled in.
 *
 * @param i18n - The section.
 * @param dir - The folder of the file.
 * @returns The configuration.
 */
export function resolveI18nConfig(i18n: XaendarI18nConfig, dir: string): I18nConfig {
  const sourceLocale = canonicalizeLocale(i18n.sourceLocale)!;
  const locales: Record<string, readonly string[]> = {};
  for (const [tag, written] of Object.entries(i18n.locales ?? {})) {
    locales[canonicalizeLocale(tag)!] = toPaths(written).map(path => resolve(dir, path));
  }

  return {
    dir,
    sourceLocale,
    source: resolve(dir, i18n.source ?? getDefaultSourcePath(sourceLocale)),
    locales,
    missing: i18n.missing ?? 'warning',
    mode: i18n.mode ?? 'build',
    url: i18n.url ?? 'prefix'
  };
}
