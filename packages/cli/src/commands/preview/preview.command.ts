import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { Command, InvalidArgumentError } from 'commander';
import { preview } from 'vite';
import type { LocaleBuildPlan } from '../../types/locale-build-plan.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import type { XaendarSsrConfig } from '../../types/xaendar-ssr-config.type';
import { readBuildPlan, runI18nBuild, toBasePathname, toLocaleBase } from '../../utils/i18n-build/i18n-build.utils';
import { createPlugins } from '../../utils/plugins';
import { REDIRECT_FILES } from '../../utils/prerender-manifests/prerender-manifests.utils';
import { previewLocales } from '../../utils/preview-locales/preview-locales.utils';
import { previewPages } from '../../utils/preview-pages/preview-pages.utils';
import { enterApplication, readXaendarConfig, resolveSsrPaths } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Reads the port given to `--port`.
 *
 * @param value - The value of the option.
 * @returns The port.
 * @throws {InvalidArgumentError} When the value is no port.
 */
function toPort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new InvalidArgumentError('Give a port, from 1 to 65535.');
  }

  return port;
}

/**
 * Checks that `xd prerender` wrote pages of a project rendered on the server, in one of its languages at least: its
 * `prerendered.json` is in the build of the server. `xd build` alone leaves no page in the one of the browser.
 *
 * @param ssr - The rendering on the server of the project.
 * @param plan - The builds of a project with `i18n`, `undefined` for any other.
 * @returns Whether it wrote some.
 */
function isPrerendered(ssr: XaendarSsrConfig, plan: LocaleBuildPlan | RuntimeBuildPlan | undefined): boolean {
  const folders = plan && !plan.mode ? plan.builds.map(({ serverOutDir }) => serverOutDir!) : [resolveSsrPaths(ssr).outDir];
  return folders.some(folder => existsSync(join(folder, 'prerendered.json')));
}

/**
 * Checks that the folder of the build of the browser holds a page, whatever its name: a project never built, or whose
 * folder holds its libraries alone, has none, and Vite would answer every path with a 404.
 *
 * @param folder - The folder.
 * @returns Whether it holds one.
 */
function holdsPage(folder: string): boolean {
  return existsSync(folder) && readdirSync(folder, { recursive: true, encoding: 'utf-8' }).some(path => path.endsWith('.html'));
}

/**
 * Tells that there is nothing to serve, and the command writing it, then exits the process with code `1`.
 */
function exitWithoutPages(): never {
  console.error('✖  The build holds no page to serve: run xd build before xd preview, or xd prerender in a project with ssr, whose npm run serve renders each page on request.');
  process.exit(1);
}

/**
 * Warns of each root page `xd prerender` did not write, left out of its routes or in a language not prerendered: without its
 * `index.html` it is a 404, as on a static host. One the host redirects itself (`ssr.redirects`) is left out on purpose.
 *
 * @param pages - The path of each root page, one for each language, and its folder.
 * @param redirects - The files holding the redirects of the host, which a project may not write.
 */
function warnOfMissingPages(pages: readonly (readonly [path: string, folder: string])[], redirects: readonly string[]): void {
  const redirected = redirects.filter(file => existsSync(file)).map(file => readFileSync(file, 'utf-8')).join('\n');
  for (const [path, folder] of pages) {
    // A line of _redirects, or an item of redirects.json
    const isRedirected = `\n${redirected}`.includes(`\n${path} `) || redirected.includes(`"from": ${JSON.stringify(path)}`);
    if (!isRedirected && !existsSync(join(folder, 'index.html'))) {
      console.warn(`⚠  The page of ${path} is not prerendered: it answers 404 here, as on a static host. Have xd prerender write it, or run npm run serve to render it on request.`);
    }
  }
}

/**
 * The `xd preview` command: serves the build of the browser as a static host does, the files `xd build` and
 * `xd prerender` wrote, to try them before deploying: the page of each route prerendered and the `404.html` for the
 * rest in a project rendered on the server, the root page for every path in any other. A project rendering each request
 * on the server runs its `server.ts` instead (`npm run serve`). Without pages, prerendered in the first, there is nothing
 * to serve, and the command exits (see {@link exitWithoutPages}); it warns of a root page left out (see {@link warnOfMissingPages}).
 *
 * A project with an `i18n` section in its `xaendar.json` is served as its `server.ts` does, the folder of each language
 * below its prefix (`/it/`), `/` leading to the language the visitor prefers (see `previewLocales`); as a project without
 * `i18n` with `"url": "none"`, whose languages share their pages.
 *
 * @returns The command.
 */
export function previewCommand(): Command {
  return new Command('preview')
    .description('Serve the build of the project, as a static host does')
    .option('-p, --port <port>', 'the port to listen on (4173 by default)', toPort)
    .action(async ({ port }: { readonly port?: number }) => {
      enterApplication('preview');
      await runI18nBuild(async () => {
        // A project with i18n has a folder per language below the one the builds share, which is the folder served
        const read = await readBuildPlan();
        // Every language at the same URLs in one build: the project is served as one without i18n
        const plan = read?.mode && read.url === 'none' ? undefined : read;
        const ssr = readXaendarConfig()?.ssr;
        if (ssr && !isPrerendered(ssr, read)) {
          exitWithoutPages();
        }

        // A project rendered on the server is served as its prerendered pages are: the page of each folder, its
        // 404.html for the rest; any other one as a single page, its index.html for every path. After the plugins,
        // which leave the pages of the first to the server. With i18n the paths of each language are led to its
        // folder, so that the answer to the ones without file is the one of the language
        const appType = ssr || plan ? 'mpa' : 'spa';
        const server = await preview({
          plugins: [...createPlugins(), {
            name: 'xd-preview',
            enforce: 'post',
            config: () => ({ appType, ...(plan && { build: { outDir: plan.mode ? plan.clientDir : plan.root } }) }),
            // The pages as a static host gives them, which the preview alone does not: the one of a route without its
            // slash, the 404.html of the folder for a path without page
            configurePreviewServer: ({ config, middlewares }) => {
              const outDir = resolve(config.root, config.build.outDir);
              if (!holdsPage(outDir)) {
                exitWithoutPages();
              }

              let rootPages: readonly (readonly [path: string, folder: string])[] = [[toBasePathname(config.base), outDir]];
              if (plan) {
                const { locales, sourceLocale } = plan;
                const folders = plan.mode
                  ? { root: plan.clientDir, clientFolder: '', shared: true }
                  : { root: plan.root, clientFolder: relative(join(plan.root, sourceLocale), plan.builds[0].outDir) };
                middlewares.use(previewLocales({ ...folders, base: toBasePathname(plan.base), locales, sourceLocale, fallback: !ssr }));
                rootPages = locales.map(locale => [toBasePathname(toLocaleBase(plan.base, locale)), join(folders.root, locale, folders.clientFolder)]);
              }

              if (ssr) {
                // At the root of the build holding them all, or in the one of each language
                const folders = [outDir, ...rootPages.map(([, folder]) => folder)];
                warnOfMissingPages(rootPages, ssr.redirects ? folders.map(folder => join(folder, REDIRECT_FILES[ssr.redirects!])) : []);
              }

              if (appType === 'mpa') {
                middlewares.use(previewPages(outDir, config.base));
              }
            }
          }],
          preview: port === undefined ? {} : { port, strictPort: true }
        });

        server.printUrls();
      });
    });
}
