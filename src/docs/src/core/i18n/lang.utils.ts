/**
 * Languages the documentation is written in.
 */
export type Lang = 'en' | 'it';

/**
 * Every documentation language, in the order they are offered to the reader.
 */
export const LANGS: readonly Lang[] = ['en', 'it'];

/**
 * Tells whether a value is one of the documentation languages.
 *
 * @param value - The value to check.
 * @returns `true` if the value is a {@link Lang}.
 */
export function isLang(value: unknown): value is Lang {
  return LANGS.includes(value as Lang);
}

/**
 * The language of the parameters of a route, English for the routes out of a language (the home page at the root, the
 * page not found of the paths of no language).
 *
 * @param params - The parameters of the route.
 * @returns The language.
 */
export function langOf(params: Readonly<Record<string, string>>): Lang {
  return isLang(params.lang) ? params.lang : 'en';
}

/**
 * The path of a page below its language, `''` for the home page: `/it/signals/computed` gives `signals/computed`.
 *
 * @param path - The path from the root of the site.
 * @returns The path of the page; the path itself, without its slashes, when it starts with no language.
 */
export function pagePathOf(path: string): string {
  const segments = path.split('/').filter(Boolean);
  return (isLang(segments[0]) ? segments.slice(1) : segments).join('/');
}
