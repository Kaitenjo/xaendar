import { locale } from '../locale/locale.utils';
import type { FormatOptions } from '../../types/format-options.type';

/**
 * How many formatters each cache keeps: a template building its options anew at every call still adds one entry per
 * distinct set, never one per call, and an application using more than this recreates the oldest.
 */
export const CACHE_SIZE = 64;

/**
 * The tag a formatter formats with: its own `locale`, else the one of the application, which a binding reading it
 * follows.
 */
export function localeOf(options: FormatOptions<object> | undefined): string {
  return options?.locale ?? locale();
}

/**
 * Writes the options of a formatter as a key of its cache, the same for the same options whatever the order of their
 * properties: its `locale` and the properties left `undefined` do not count.
 *
 * @param options - The options, as the caller gave them.
 * @returns The key, an empty string for no options.
 */
export function optionsKey(options: object | undefined): string {
  if (!options) {
    return '';
  }

  let key = '';
  for (const name of Object.keys(options).sort()) {
    const value = (options as Record<string, unknown>)[name];
    if (name !== 'locale' && value !== undefined) {
      key += `${name}=${String(value)};`;
    }
  }

  return key;
}

/**
 * Keeps a formatter in its cache, dropping the oldest one when the cache is full.
 *
 * @param cache - The cache.
 * @param key - The key of the formatter.
 * @param formatter - The formatter.
 * @returns The formatter.
 */
export function remember<Formatter>(cache: Map<string, Formatter>, key: string, formatter: Formatter): Formatter {
  if (cache.size >= CACHE_SIZE) {
    cache.delete(cache.keys().next().value!);
  }

  cache.set(key, formatter);
  return formatter;
}
