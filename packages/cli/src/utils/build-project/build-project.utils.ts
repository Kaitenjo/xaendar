import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { build, resolveConfig, type Rolldown } from 'vite';
import type { LocaleBuild } from '../../types/locale-build.type';
import { readBuildPlan, runI18nBuild, writeLocaleManifest } from '../i18n-build/i18n-build.utils';
import { createPlugins } from '../plugins';
import { readXaendarConfig, resolveSsrPaths } from '../xaendar-config/xaendar-config.utils';

/**
 * Builds the project with the shared plugins: the application for the browser, as its Vite configuration declares it,
 * then, when the `xaendar.json` declares the rendering on the server, its entry for the server, into the folder of the
 * build of the server, which is emptied first, and copies the `index.html` of the build of the browser there: the
 * server reads that copy as the template of its pages, which `xd prerender` leaves as it is when it writes the page of
 * `/` in place of the `index.html` of the build of the browser.
 *
 * Exits the process with code `1`, building nothing, when the folder of the build of the server holds the one of the
 * browser (`"outDir": "dist"`), whose files its build would remove, and once built when the build of the browser holds
 * no `index.html`. The dependencies of the server build stay imports of the packages, so that the server loads a
 * single copy of `@xaendar/core`, the one of the project.
 *
 * With the build of a locale (a project with `i18n`, see {@link buildLocales}), the plugins compile in that language and the
 * builds go into its folders, under its `base`, with the layout the project has without `i18n`.
 *
 * @param staticReport - Whether the build tells what keeps each interactive component in the bundle of the browser.
 * @param locale - The build of one language of a project with `i18n`, `undefined` for any other.
 * @returns A promise resolving once the project is built, to the absolute path of the entry of the server built, as
 *   Vite names it (`.mjs` in a package not declaring `"type": "module"`), `undefined` without rendering on the server.
 */
export async function buildProject(staticReport?: boolean, locale?: LocaleBuild): Promise<string | undefined> {
  const ssr = readXaendarConfig()?.ssr;
  const ssrPaths = ssr && { ...resolveSsrPaths(ssr), ...(locale && { outDir: locale.serverOutDir! }) };
  const inline = locale && { base: locale.base };
  let clientDir = '';
  if (ssrPaths) {
    // The build of the server empties its folder: one holding the build of the browser would remove it
    if (locale) {
      clientDir = locale.outDir;
    } else {
      const { root, build: { outDir: clientOutDir } } = await resolveConfig({}, 'build', 'production');
      clientDir = resolve(root, clientOutDir);
    }

    const path = relative(ssrPaths.outDir, clientDir);
    if (path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)) {
      console.error(`✖  The folder of the build of the server, ${ssrPaths.outDir}, holds the one of the browser, ${clientDir}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
      process.exit(1);
    }
  }

  await build(locale ? { plugins: createPlugins(staticReport, locale.i18n), ...inline, build: { outDir: locale.outDir } } : { plugins: createPlugins(staticReport) });
  if (!ssrPaths) {
    return undefined;
  }

  const { entry, outDir } = ssrPaths;
  // Never watched, whatever the configuration says: the build gives its files
  const output = await build({
    plugins: createPlugins(undefined, locale?.i18n),
    ...inline,
    build: { ssr: entry, outDir, emptyOutDir: true, copyPublicDir: false, watch: null }
  }) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
  await copyTemplate(clientDir, outDir);
  const outputs = Array.isArray(output) ? output : [output];
  for (let i = 0; i < outputs.length; i++) {
    const chunk = outputs[i].output.find(file => file.type === 'chunk' && file.isEntry);
    if (chunk) {
      return resolve(outDir, chunk.fileName);
    }
  }

  return undefined;
}

/**
 * Copies the `index.html` of the build of the browser, the template of the pages, into the build of the server, which
 * the server reads, since `xd prerender` writes the page of `/` in place of the first one.
 *
 * Exits the process with code `1` when the build of the browser holds no `index.html`.
 *
 * @param clientDir - The folder of the build of the browser.
 * @param serverDir - The folder of the build of the server.
 * @returns A promise resolving once the template is copied.
 */
async function copyTemplate(clientDir: string, serverDir: string): Promise<void> {
  const path = resolve(clientDir, 'index.html');
  const template = await readFile(path).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? undefined : Promise.reject(error));
  if (!template) {
    console.error(`✖  ${path} is missing: the server reads it as the template of its pages.`);
    process.exit(1);
  }

  await writeFile(resolve(serverDir, 'index.html'), template);
}

/**
 * Builds the project in each of its languages when its `xaendar.json` has an `i18n` section, as {@link buildProject} builds
 * it otherwise: one build for the source language and one for each of `locales`, or for the one asked for, run one after
 * the other and stopping at the first that fails, each into `<dist>/<locale>` with the layout `dist` has without `i18n`, under the
 * `base` `<base>/<locale>/`, with the messages of its catalog written in the templates and the code (see
 * `planLocaleBuilds`). Each language is reported, and `i18n.json` (the languages and the base) is written at the root of the
 * builds once they are done.
 *
 * What the user can fix (a language that is not one of the project, a catalog that cannot be read, a project without `i18n`
 * asked for a language) is printed as the error of the command, with the exit code `1`.
 *
 * @param staticReport - Whether each build tells what keeps each interactive component in the bundle of the browser.
 * @param only - The language to build, the tag the user gave to `--locale`, every one by default.
 * @returns A promise resolving once the project is built.
 */
export async function buildLocales(staticReport?: boolean, only?: string): Promise<void> {
  await runI18nBuild(async () => {
    const plan = await readBuildPlan(only);
    if (!plan) {
      await buildProject(staticReport);
      return;
    }

    for (let i = 0; i < plan.builds.length; i++) {
      const locale = plan.builds[i];
      console.log(`●  ${locale.locale}: building into ${relative(process.cwd(), locale.outDir) || '.'} (base ${locale.base})`);
      await buildProject(staticReport, locale);
      console.log(`✔  ${locale.locale} built`);
    }

    await writeLocaleManifest(plan);
  });
}
