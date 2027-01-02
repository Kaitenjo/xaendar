/**
 * The internationalization of a project as the editor reads it, from the `i18n` section of its `xaendar.json`: the tags
 * canonical, the paths absolute, the defaults filled in (the same as `readI18nConfig` of `@xaendar/cli`).
 */
export type ProjectI18n = {
  /**
   * The language of the messages of the templates and of the code, as `Intl.getCanonicalLocales` writes it.
   */
  readonly sourceLocale: string;
  /**
   * The absolute path of the catalog of the messages of the project.
   */
  readonly source: string;
  /**
   * The absolute paths of the catalogs of each language the project is translated into, by its canonical tag, in the order the
   * file lists them: a message takes the text of the first one that translates it.
   */
  readonly locales: Readonly<Record<string, readonly string[]>>;
  /**
   * What a message with no translation is: a problem of the build (`error`, `warning`) or none (`ignore`).
   */
  readonly missing: 'error' | 'warning' | 'ignore';
  /**
   * How the project speaks its languages: `build`, one build each, or `runtime`, one build for them all.
   */
  readonly mode: 'build' | 'runtime';
  /**
   * Where the language of a page is read: the first segment of its path (`prefix`), or nowhere in the URL (`none`, with the
   * mode `runtime` only).
   */
  readonly url: 'prefix' | 'none';
};
