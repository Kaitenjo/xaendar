import type { XaendarPluginOptions } from '@xaendar/build-tools';

/**
 * The build of one language of a project with `i18n` (see `planLocaleBuilds`).
 */
export type LocaleBuild = {
  /**
   * Never given: it tells the build from the one holding every language (see `RuntimeBuildPlan`).
   */
  readonly mode?: undefined;
  /**
   * The language, its canonical tag (`pt-BR`).
   */
  readonly locale: string;
  /**
   * The `base` of Vite of the build: the one of the project followed by the locale (`/it/`, `/app/it/`).
   */
  readonly base: string;
  /**
   * The folder of the build of the browser: the one of a project without `i18n` inside `<root>/<locale>`.
   */
  readonly outDir: string;
  /**
   * The folder of the build of the server, `undefined` in a project that does not render on the server.
   */
  readonly serverOutDir?: string;
  /**
   * The `i18n` option of the plugin: the locale, its catalog and what a message with no translation is.
   */
  readonly i18n: NonNullable<XaendarPluginOptions['i18n']>;
};
