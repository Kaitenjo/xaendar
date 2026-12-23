import type { LocaleBuild } from './locale-build.type';

/**
 * The builds of a project with `i18n`: one for each language (see `planLocaleBuilds`).
 */
export type LocaleBuildPlan = {
  /**
   * Never given: it tells the plan from the one of a build holding every language (see `RuntimeBuildPlan`).
   */
  readonly mode?: undefined;
  /**
   * The folder the builds of the languages go below, `dist` for a project built into `dist/client` and `dist/server`.
   */
  readonly root: string;
  /**
   * The `base` of Vite of the project, before the languages: a path or an absolute URL, ending with a slash.
   */
  readonly base: string;
  /**
   * The source language.
   */
  readonly sourceLocale: string;
  /**
   * Every language of the project, the source one first, whatever the ones built.
   */
  readonly locales: readonly string[];
  /**
   * The builds to run, in order: every language, or the one asked for.
   */
  readonly builds: readonly LocaleBuild[];
};
