import type { XaendarPluginOptions } from '@xaendar/build-tools';
import type { I18nUrl } from './i18n-url.type';

/**
 * The build of a project with `i18n` in the mode `runtime`: one for every language, with the `base` and the folders its
 * configuration gives (see `planRuntimeBuild`).
 */
export type RuntimeBuildPlan = {
  /**
   * Tells it from the plan of a build for each language.
   */
  readonly mode: 'runtime';
  /**
   * The folder the build of the browser shares with the one of the server, which holds `i18n.json`.
   */
  readonly root: string;
  /**
   * The `base` of Vite of the project, before the languages.
   */
  readonly base: string;
  /**
   * The source language.
   */
  readonly sourceLocale: string;
  /**
   * Every language of the project, the source one first.
   */
  readonly locales: readonly string[];
  /**
   * Where the language of a page is read: `prefix`, each language having its `index.html` in its folder, or `none`, a
   * single one for them all.
   */
  readonly url: I18nUrl;
  /**
   * The folder of the build of the browser.
   */
  readonly clientDir: string;
  /**
   * The folder of the build of the server, `undefined` in a project that does not render on the server.
   */
  readonly serverDir?: string;
  /**
   * The `i18n` option of the plugin: the languages, with what reads their catalogs.
   */
  readonly i18n: NonNullable<XaendarPluginOptions['i18n']>;
};
