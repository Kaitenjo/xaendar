/**
 * Where the language of a page is read:
 * - `prefix`: the first segment of its path below the base (`/it/about`);
 * - `none`: nowhere in the URL, which is the same for every language.
 */
export type I18nUrl = 'prefix' | 'none';
