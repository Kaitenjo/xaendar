import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { build, type Rolldown } from 'vite';
import type { LocaleBuild } from '../../types/locale-build.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import { resolveBuildConfig } from '../build-config/build-config.utils';
import { readBuildPlan, removeLocaleManifest, runI18nBuild, writeLocaleManifest } from '../i18n-build/i18n-build.utils';
import { createPlugins } from '../plugins';
import { readXaendarConfig, resolveSsrPaths, SSR_OUTLET } from '../xaendar-config/xaendar-config.utils';

/**
 * Builds the project with the shared plugins: the application for the browser, as its Vite configuration declares it,
 * then, when the `xaendar.json` declares the rendering on the server, its entry for the server, into the folder of the
 * build of the server, which is emptied first, and copies the `index.html` of the build of the browser there: the
 * server reads that copy as the template of its pages, which `xd prerender` leaves as it is when it writes the page of
 * `/` in place of the `index.html` of the build of the browser.
 *
 * Exits the process with code `1`, building nothing, when the folder of the build of the server holds the one of the
 * browser (`"outDir": "dist"`) or the sources of the project (`"outDir": "src"`), whose files its build would remove, and once built when the build of the browser holds
 * no `index.html`. The dependencies of the server build stay imports of the packages, so that the server loads a
 * single copy of `@xaendar/core`, the one of the project.
 *
 * With the build of a locale (a project with `i18n`, see {@link buildLocales}), the plugins compile in that language and the
 * builds go into its folders, under its `base`, with the layout the project has without `i18n`. With the one build of the mode
 * `runtime` the `base` and the folders are the ones of the project; when the URLs tell the language, the build of the browser
 * holds an `index.html` for each in its folder (`it/index.html`), and so does the one of the server. Without `i18n` the
 * `i18n.json` of an older build is removed (see `removeLocaleManifest`).
 *
 * @param staticReport - Whether the build tells what keeps each interactive component in the bundle of the browser.
 * @param i18n - The build of one language of a project with `i18n`, or the one holding them all, `undefined` for any other.
 * @returns A promise resolving once the project is built, to the absolute path of the entry of the server built, as
 *   Vite names it (`.mjs` in a package not declaring `"type": "module"`), `undefined` without rendering on the server.
 */
export async function buildProject(staticReport?: boolean, i18n?: LocaleBuild | RuntimeBuildPlan): Promise<string | undefined> {
  const runtime = i18n?.mode && i18n;
  const locale = i18n?.mode ? undefined : i18n;
  const ssr = readXaendarConfig()?.ssr;
  const ssrPaths = ssr && { ...resolveSsrPaths(ssr), ...(locale && { outDir: locale.serverOutDir! }) };
  const inline = locale && { base: locale.base };
  let clientDir = '';
  const sources = [process.cwd()];
  if (ssrPaths) {
    // The build of the server empties its folder: one holding the build of the browser would remove it
    if (locale) {
      clientDir = locale.outDir;
    } else {
      const { root, publicDir, build: { outDir: clientOutDir } } = await resolveBuildConfig();
      clientDir = resolve(root, clientOutDir);
      sources.push(resolve(root), publicDir);
    }

    // N.B. Deliberate: emptied whatever Vite checks on its own (`emptyOutDir: true`), a folder holding the sources would lose them
    const held = [...sources, ssrPaths.entry].find(path => path && isWithin(path, ssrPaths.outDir)) ?? (isWithin(ssrPaths.outDir, process.cwd()) ? await findModule(ssrPaths.outDir) : undefined);
    if (held && !isWithin(clientDir, ssrPaths.outDir)) {
      console.error(`✖  The folder of the build of the server, ${ssrPaths.outDir}, holds the sources of the project, ${held}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
      process.exit(1);
    }

    if (isWithin(clientDir, ssrPaths.outDir)) {
      console.error(`✖  The folder of the build of the server, ${ssrPaths.outDir}, holds the one of the browser, ${clientDir}, which its build would empty: give ssr.outDir of xaendar.json a folder of its own.`);
      process.exit(1);
    }
  }

  const plugins = i18n ? createPlugins(staticReport, i18n.i18n) : createPlugins(staticReport);
  await build(locale ? { plugins, ...inline, build: { outDir: locale.outDir } } : { plugins });
  if (!ssrPaths) {
    return undefined;
  }

  const { entry, outDir } = ssrPaths;
  // The pages it lists are the ones of an older build, which the build of the browser replaced: a folder not emptied below
  // would keep it
  await rm(resolve(outDir, 'prerendered.json'), { force: true });
  if (!i18n) {
    await removeLocaleManifest(outDir);
  }

  // Never watched, whatever the configuration says: the build gives its files. A folder outside of the project is not
  // emptied, as Vite does by default: it may hold more than the build
  const output = await build({
    plugins: createPlugins(undefined, i18n?.i18n),
    ...inline,
    build: { ssr: entry, outDir, emptyOutDir: isWithin(outDir, process.cwd()), copyPublicDir: false, watch: null }
  }) as Rolldown.RolldownOutput | Rolldown.RolldownOutput[];
  if (runtime && runtime.url === 'prefix') {
    for (const language of runtime.locales) {
      await copyTemplate(resolve(clientDir, language), resolve(outDir, language));
    }
  } else {
    await copyTemplate(clientDir, outDir);
  }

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
 * Finds a TypeScript module in a folder: a build writes none, so the folder holds sources.
 *
 * @param folder - The folder, absolute, missing before the first build.
 * @returns A promise resolving to the path of the first one found, `undefined` without any.
 */
async function findModule(folder: string): Promise<string | undefined> {
  const files = await readdir(folder, { recursive: true }).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? [] : Promise.reject(error));
  const module = files.find(file => file.endsWith('.ts'));
  return module && resolve(folder, module);
}

/**
 * Tells whether a path is a folder or inside it.
 *
 * @param path - The path, absolute.
 * @param folder - The folder, absolute.
 * @returns `true` when it is.
 */
function isWithin(path: string, folder: string): boolean {
  const inside = relative(folder, path);
  return inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}

/**
 * Copies the `index.html` of the build of the browser, the template of the pages, into the build of the server, which
 * the server reads, since `xd prerender` writes the page of `/` in place of the first one.
 *
 * Exits the process with code `1` when the build of the browser holds no `index.html`, or one without `<!--xd-ssr-->`, which a plugin
 * minifying it may have removed: every page would be answered without its content.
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

  if (!template.includes(SSR_OUTLET)) {
    console.error(`✖  ${path} holds no ${SSR_OUTLET}: write it where the page renders its root component, and keep the comments of the page if it is minified.`);
    process.exit(1);
  }

  await mkdir(serverDir, { recursive: true });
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
 * In the mode `runtime` it is built once, with every language in it, into its own folders, then `i18n.json` is written.
 *
 * What the user can fix (a language that is not one of the project, a catalog that cannot be read, a project without `i18n`
 * asked for a language) is printed as the error of the command, with the exit code `1`.
 *
 * @param staticReport - Whether each build tells what keeps each interactive component in the bundle of the browser.
 * @param only - The language to build, the tag the user gave to `--locale`, every one by default.
 * @returns A promise resolving once the command ends, to whether the project is built, no error of the user printed.
 */
export function buildLocales(staticReport?: boolean, only?: string): Promise<boolean> {
  return runI18nBuild(async () => {
    const plan = await readBuildPlan(only);
    if (!plan) {
      await buildProject(staticReport);
      return;
    }

    if (plan.mode) {
      console.log(`●  ${plan.locales.join(', ')}: building into ${relative(process.cwd(), plan.root) || '.'}`);
      await buildProject(staticReport, plan);
      console.log(`✔  ${plan.locales.length} languages built`);
      await writeLocaleManifest(plan);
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
