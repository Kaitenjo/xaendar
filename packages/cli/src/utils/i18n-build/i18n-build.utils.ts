import { XaendarPluginError, type XaendarPluginOptions } from '@xaendar/build-tools';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { I18nUrl } from '../../types/i18n-url.type';
import type { LocaleBuild } from '../../types/locale-build.type';
import type { LocaleBuildPlan } from '../../types/locale-build-plan.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import { resolveBuildConfig } from '../build-config/build-config.utils';
import { isInside } from '../directory/directory.utils';
import { readTranslations } from '../i18n-catalog/i18n-catalog.utils';
import { canonicalizeLocale } from '../i18n-config/i18n-config.utils';
import { I18nCommandError } from '../i18n-tools/i18n-tools.utils';
import { readI18nConfig, readXaendarConfig, resolveSsrPaths } from '../xaendar-config/xaendar-config.utils';

/**
 * The file `xd build` writes at the root of the builds of a project with `i18n`, which the server of the application and
 * `xd preview` read: the languages built, the source one, and the path they are served below.
 */
export const LOCALE_MANIFEST = 'i18n.json';

/**
 * What {@link LOCALE_MANIFEST} holds.
 */
export type LocaleManifest = {
  /**
   * The source language: the one `/` answers when the language of the visitor is none of the others.
   */
  readonly sourceLocale: string;
  /**
   * Every language the project is built in, the source one first.
   */
  readonly locales: readonly string[];
  /**
   * The path the application is served from, the `base` of Vite as a path, below which each language has its folder.
   */
  readonly base: string;
  /**
   * `runtime` for one build holding every language, missing for a build for each.
   */
  readonly mode?: 'runtime';
  /**
   * Where the language of a page is read in the mode `runtime`, missing in the other, whose languages have a prefix.
   */
  readonly url?: I18nUrl;
};

/**
 * Gives the path of a `base` of Vite: the path of a URL (`/app/` for `https://cdn.example.com/app/`).
 *
 * @param base - The `base`, a path or an absolute URL, ending with a slash.
 * @returns The path.
 */
export function toBasePathname(base: string): string {
  return URL.parse(base)?.pathname ?? base;
}

/**
 * Finds the folder the builds of the locales go below, the one `dist` is for a project without `i18n`: the folder the
 * build of the browser shares with the one of the server (`dist` for `dist/client` and `dist/server`), the build of the
 * browser itself without a server. The build of a locale is the same layout in `<root>/<locale>`.
 *
 * @param clientDir - The folder of the build of the browser.
 * @param serverDir - The folder of the build of the server, `undefined` in a project that does not render on the server.
 * @param projectDir - The folder of the project.
 * @returns The folder.
 * @throws An {@link I18nCommandError} when it would be the project or a folder outside of it.
 */
export function findBuildRoot(clientDir: string, serverDir: string | undefined, projectDir: string): string {
  let root = clientDir;
  while (serverDir !== undefined && serverDir !== root && !serverDir.startsWith(root + sep) && dirname(root) !== root) {
    root = dirname(root);
  }

  if (!relative(projectDir, root) || !isInside(root, projectDir)) {
    throw new I18nCommandError(serverDir === undefined
      ? `The folder of the build, ${clientDir}, is the project or outside of it: with i18n each language is built into its own folder in it, give build.outDir of vite.config.ts a folder of the project, as dist.`
      : `The folders of the build of the browser, ${clientDir}, and of the server, ${serverDir}, share no folder of the project: with i18n each language is built into its own folder in the one they share, give outDir of vite.config.ts and ssr.outDir of xaendar.json folders in a common one, as dist/client and dist/server.`);
  }

  return root;
}

/**
 * Gives the `base` of the build of a locale: the `base` of the project followed by the tag of the locale (`/it/`).
 *
 * @param base - The `base` of Vite of the project, a path or an absolute URL, ending with a slash.
 * @param locale - The canonical tag of the locale.
 * @returns The `base` of its build.
 * @throws An {@link I18nCommandError} for a relative `base` (`./`), which names no path to put the locale in.
 */
export function toLocaleBase(base: string, locale: string): string {
  if (!base.startsWith('/') && !/^https?:\/\//.test(base)) {
    throw new I18nCommandError(`The base of the project, "${base}", is relative: with i18n each language is served below its own path, give base of vite.config.ts a path (/) or a URL.`);
  }

  return `${base.endsWith('/') ? base : `${base}/`}${locale}/`;
}

/**
 * Gives the options of the plugin compiling in one locale: the locale, its catalog, which `xd extract-i18n` and the
 * translators keep (the source language has none: its messages are the ones of the code), and what a message with no
 * translation is.
 *
 * @param config - The `i18n` section of `xaendar.json`.
 * @param locale - The canonical tag of the locale, the source one or one of `locales`.
 * @returns The `i18n` option of the plugin.
 * @throws An {@link I18nCommandError} when the catalog cannot be read.
 */
export function toLocaleOptions(config: I18nConfig, locale: string): NonNullable<XaendarPluginOptions['i18n']> {
  if (locale === config.sourceLocale) {
    return { locale, missing: config.missing };
  }

  return { locale, catalog: readTranslations(config.locales[locale], config.dir), missing: config.missing };
}

/**
 * Gives the options of the plugin for a build holding every language: the catalogs, read each time the plugin asks for them,
 * so that the dev server follows their files, which the errors name.
 *
 * @param config - The `i18n` section of `xaendar.json`, in the mode `runtime`.
 * @returns The `i18n` option of the plugin.
 */
export function toRuntimeOptions(config: I18nConfig): NonNullable<XaendarPluginOptions['i18n']> {
  const { dir, sourceLocale, locales, url, missing } = config;
  return {
    mode: 'runtime',
    sourceLocale,
    catalogs: () => Object.fromEntries(Object.entries(locales).map(([locale, paths]) => [locale, readTranslations(paths, dir)])),
    files: locales,
    url,
    missing
  };
}

/**
 * Finds the locales a command works on: the one asked for, or every one of the project.
 *
 * @param config - The `i18n` section of `xaendar.json`.
 * @param only - The tag the user gave to `--locale`.
 * @returns The canonical tags, the source locale first.
 * @throws An {@link I18nCommandError} when the tag is not one of the project.
 */
export function selectLocales(config: I18nConfig, only: string | undefined): string[] {
  const locales = [config.sourceLocale, ...Object.keys(config.locales)];
  if (only === undefined) {
    return locales;
  }

  const locale = canonicalizeLocale(only);
  if (locale === undefined || !locales.includes(locale)) {
    throw new I18nCommandError(`--locale ${only}: ${only} is not a language of the project, whose xaendar.json builds ${locales.join(', ')}.`);
  }

  return [locale];
}

/**
 * Plans the builds of a project with `i18n`: one for the source language and one for each of its `locales`, or for the
 * one asked for, each with the same layout as the build of a project without `i18n` inside `<root>/<locale>`, its `base`
 * the one of the project followed by the locale, and the options of the plugin giving it its catalog.
 *
 * @param config - The `i18n` section of `xaendar.json`.
 * @param paths - The `base` and the folders of the builds of the project: the browser's, the server's when it renders there.
 * @param only - The tag the user gave to `--locale`, if any.
 * @returns The plan.
 * @throws An {@link I18nCommandError} when the locale asked for is not one of the project, the folders of the builds have no
 *   common folder, the `base` is relative or a catalog cannot be read.
 */
export function planLocaleBuilds(config: I18nConfig, paths: { readonly base: string, readonly clientDir: string, readonly serverDir?: string }, only?: string): LocaleBuildPlan {
  const { base, clientDir, serverDir } = paths;
  const locales = selectLocales(config, only);
  const root = findBuildRoot(clientDir, serverDir, config.dir);
  const builds = locales.map((locale): LocaleBuild => ({
    locale,
    base: toLocaleBase(base, locale),
    outDir: join(root, locale, relative(root, clientDir)),
    serverOutDir: serverDir === undefined ? undefined : join(root, locale, relative(root, serverDir)),
    i18n: toLocaleOptions(config, locale)
  }));
  return { root, base, sourceLocale: config.sourceLocale, locales: [config.sourceLocale, ...Object.keys(config.locales)], builds };
}

/**
 * Plans the build of a project with `i18n` in the mode `runtime`: a single one, with the `base` and the folders of the
 * project.
 *
 * @param config - The `i18n` section of `xaendar.json`.
 * @param paths - The `base` and the folders of the builds of the project: the browser's, the server's when it renders there.
 * @returns The plan.
 * @throws An {@link I18nCommandError} when the folders of the builds have no common folder, or the `base` is relative and each
 *   language is served below its own path.
 */
export function planRuntimeBuild(config: I18nConfig, paths: { readonly base: string, readonly clientDir: string, readonly serverDir?: string }): RuntimeBuildPlan {
  const { base, clientDir, serverDir } = paths;
  const { sourceLocale, url } = config;
  if (url === 'prefix') {
    toLocaleBase(base, sourceLocale);
  }

  return {
    mode: 'runtime',
    root: findBuildRoot(clientDir, serverDir, config.dir),
    base,
    sourceLocale,
    locales: selectLocales(config, undefined),
    url,
    clientDir,
    serverDir,
    i18n: toRuntimeOptions(config)
  };
}

/**
 * Refuses a language asked for in the mode `runtime`, whose build and dev server hold them all.
 *
 * @param only - The tag the user gave to `--locale`, if any.
 * @throws An {@link I18nCommandError} when there is one.
 */
function refuseLocale(only: string | undefined): void {
  if (only !== undefined) {
    throw new I18nCommandError(`--locale ${only}: the project speaks every language in one build ("mode": "runtime" in the i18n section of xaendar.json): run the command without --locale.`);
  }
}

/**
 * Reads the plan of the builds of the project in the working directory: its `i18n` section, the `base` and the folder of
 * the build of the browser of its Vite configuration (in the mode of the build) and the one of the server of its
 * `xaendar.json`.
 *
 * @param only - The tag the user gave to `--locale`, if any.
 * @returns The plan, of one build for each language or, in the mode `runtime`, of one holding them all, `undefined` for a
 *   project without `i18n` (which builds as it always did).
 * @throws An {@link I18nCommandError} as {@link planLocaleBuilds} and {@link planRuntimeBuild} do, or when `--locale` is given to
 *   a project without `i18n` or in the mode `runtime`.
 */
export async function readBuildPlan(only?: string): Promise<LocaleBuildPlan | RuntimeBuildPlan | undefined> {
  const config = readI18nConfig(process.cwd());
  if (!config) {
    if (only !== undefined) {
      throw new I18nCommandError(`--locale ${only}: xaendar.json has no i18n section, so the project is built in no language: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.`);
    }

    return undefined;
  }

  const runtime = config.mode === 'runtime';
  if (runtime) {
    refuseLocale(only);
  }

  const ssr = readXaendarConfig()?.ssr;
  const { root, base, build } = await resolveBuildConfig();
  const paths = { base, clientDir: resolve(root, build.outDir), serverDir: ssr && resolveSsrPaths(ssr).outDir };
  return runtime ? planRuntimeBuild(config, paths) : planLocaleBuilds(config, paths, only);
}

/**
 * Reads the `i18n` option of the plugin for the dev server of the project in the working directory: the language asked for,
 * the source one by default, with its catalog, read each time the plugin asks for it, since the dev server follows its files.
 * The dev server serves one language, at `/`; another is another start. In the mode `runtime` it serves them all (see
 * {@link toRuntimeOptions}).
 *
 * With `--pseudo` it serves the source language written to try the interface before its translations, no catalog read: in the
 * mode `runtime` the other languages are there, for their prefixes and their formats, with the same texts.
 *
 * @param locale - The tag the user gave to `--locale`, if any.
 * @param pseudo - Whether the user gave `--pseudo`.
 * @returns The option, `undefined` for a project without `i18n` (served as it always was).
 * @throws An {@link I18nCommandError} when the language is not one of the project, or one is asked for in a project without
 *   `i18n`, in the mode `runtime` or with `--pseudo`, or `--pseudo` is given to a project without `i18n`; the
 *   function reading a catalog throws one when it cannot.
 */
export function readLocaleOptions(locale?: string, pseudo = false): XaendarPluginOptions['i18n'] {
  const config = readI18nConfig(process.cwd());
  if (!config) {
    if (locale !== undefined) {
      throw new I18nCommandError(`--locale ${locale}: xaendar.json has no i18n section, so the project is served in no language: add { "i18n": { "sourceLocale": "en", "locales": { "it": "locale/messages.it.json" } } }.`);
    }

    if (pseudo) {
      throw new I18nCommandError('--pseudo: xaendar.json has no i18n section, so the project marks no message to show: add { "i18n": { "sourceLocale": "en" } }.');
    }

    return undefined;
  }

  if (pseudo) {
    if (locale !== undefined) {
      throw new I18nCommandError(`--locale ${locale}: --pseudo shows the messages of the source language, whatever their translations: run the command with one of the two.`);
    }

    const { sourceLocale, locales, mode, url } = config;
    return mode === 'runtime'
      ? { mode, sourceLocale, catalogs: Object.fromEntries(Object.keys(locales).map(tag => [tag, {}])), url, pseudo }
      : { locale: sourceLocale, pseudo };
  }

  if (config.mode === 'runtime') {
    refuseLocale(locale);
    return toRuntimeOptions(config);
  }

  const [tag] = selectLocales(config, locale ?? config.sourceLocale);
  return tag === config.sourceLocale ? toLocaleOptions(config, tag) : { locale: tag, catalog: () => readTranslations(config.locales[tag], config.dir), files: config.locales[tag], missing: config.missing };
}

/**
 * Writes the file the server of the application and `xd preview` read to know the languages (see {@link LocaleManifest}).
 *
 * @param plan - The plan of the builds.
 * @returns A promise resolving once it is written.
 */
export async function writeLocaleManifest(plan: LocaleBuildPlan | RuntimeBuildPlan): Promise<void> {
  const manifest: LocaleManifest = { sourceLocale: plan.sourceLocale, locales: plan.locales, base: toBasePathname(plan.base), ...(plan.mode && { mode: plan.mode, url: plan.url }) };
  await writeFile(join(plan.root, LOCALE_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
}

/**
 * Removes the file {@link writeLocaleManifest} wrote when the project had an `i18n` section: its server would look for the build of
 * each language, which the one of a project without `i18n` does not write. A file of the project with that name, next to a build of
 * the server written among its sources, stays.
 *
 * @param serverDir - The folder of the build of the server.
 * @returns A promise resolving once there is none.
 */
export async function removeLocaleManifest(serverDir: string): Promise<void> {
  const path = join(dirname(serverDir), LOCALE_MANIFEST);
  const content = await readFile(path, 'utf-8').catch(() => '');
  if (/^\{\s+"sourceLocale": .+,\s+"locales": \[/.test(content)) {
    await rm(path);
  }
}

/**
 * Runs a command of the builds, printing what its user can fix (a language that is not one of the project, a catalog that
 * cannot be read, folders of the builds with nothing in common, a compiler extension that cannot be loaded) as the error of
 * the command, `✖  <message>`, and setting the exit code to `1`: the stack of Node or Vite would tell the user nothing.
 *
 * @param run - The command.
 * @returns A promise resolving once the command ends, to whether it did without such an error.
 */
export async function runI18nBuild(run: () => Promise<void>): Promise<boolean> {
  try {
    await run();
    return true;
  } catch (error) {
    if (!(error instanceof I18nCommandError || error instanceof XaendarPluginError)) {
      throw error;
    }

    console.error(`✖  ${error.message}`);
    process.exitCode = 1;
    return false;
  }
}
