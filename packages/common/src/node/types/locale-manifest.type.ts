/**
 * What `xd build` writes into `i18n.json`, missing in a project without `i18n`: the languages, the source one, the path they are
 * served below, and, in the mode `runtime` (one build holding every language, a build for each otherwise), whether the URL of a
 * page tells its language (`prefix`, `/it/about`) or every language has the same ones (`none`).
 */
export type LocaleManifest = {
  readonly sourceLocale: string;
  readonly locales: readonly string[];
  readonly base: string;
  readonly mode?: 'runtime';
  readonly url?: 'prefix' | 'none';
};
