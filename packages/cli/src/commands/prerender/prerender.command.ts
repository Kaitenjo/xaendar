import { fillPageTemplate, type RenderedPage, toRenderedPage, toSameOriginPath } from '@xaendar/common';
import { Command } from 'commander';
import { statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveConfig } from 'vite';
import { buildProject } from '../../utils/build-project/build-project.utils';
import { writeContentSecurityPolicy } from '../../utils/content-security-policy/content-security-policy.utils';
import { enterProject, readXaendarConfig, SSR_OUTLET } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Creates and returns the `prerender` command (alias `p`), rendering the routes of the project into HTML files (see
 * {@link prerender}).
 *
 * @returns The configured `prerender` {@link Command} instance ready to be added to the root program.
 */
export function prerenderCommand(): Command {
  return new Command('prerender')
    .alias('p')
    .description('Build the project and render its routes into HTML files')
    .action(async () => await prerender());
}

/**
 * Builds the project and renders each route its `xaendar.json` lists (`"ssr": { "prerender": ["/", "/about"] }`, `/`
 * by default) into an HTML file of the build of the browser: its `index.html`, with the HTML `render(route)` of the
 * entry of the server returns in place of `<!--xd-ssr-->` (and the title of a `RenderedPage` in place of its own), written as the `index.html` of the folder of the route, so
 * that a static server serves the pages already rendered. The page of `/` replaces the `index.html` of the build. Each
 * route goes through `toSameOriginPath` of `@xaendar/common`, as the request of a server does: `about` and `//about`
 * are `/about`. Its folder is named by its decoded path without the query string, which is what a static server reads
 * (`/caf%C3%A9?x=1` is written into `café/`). With `csp` in the `ssr` of `xaendar.json`, each page gets that policy
 * with the hashes of its inline `<script>` and `<style>` (`writeContentSecurityPolicy`), so that it needs no
 * `'unsafe-inline'`.
 *
 * Exits the process with code `1`, writing no page, when the project does not render on the server, its `index.html`
 * holds no `<!--xd-ssr-->`, a route leads outside of the build of the browser or names one of its files (`/index.html`,
 * `/favicon.ico`), or its entry does not export `render`.
 *
 * @returns A promise resolving once every route is written.
 */
async function prerender(): Promise<void> {
  enterProject();
  const ssr = readXaendarConfig()?.ssr;
  if (!ssr) {
    console.error('✖  The project does not render on the server: declare "ssr": { "entry": "src/entry-server" } in its xaendar.json.');
    process.exit(1);
  }

  // The entry of the server, as Vite names it: `.mjs` in a package not declaring "type": "module"
  const builtEntry = (await buildProject())!;

  // In the mode of the build, whose configuration may name another folder
  const { root, build } = await resolveConfig({}, 'build', 'production');
  const clientDir = resolve(root, build.outDir);
  const templatePath = resolve(clientDir, 'index.html');
  const template = await readFile(templatePath, 'utf-8');
  if (!template.includes(SSR_OUTLET)) {
    console.error(`✖  ${templatePath} holds no ${SSR_OUTLET}: write it where the page renders its root component.`);
    process.exit(1);
  }

  const render: ((url: string) => Promise<string | RenderedPage>) | undefined = (await import(pathToFileURL(builtEntry).href)).render;
  if (!render) {
    console.error(`✖  ${ssr.entry} does not export render(url): export the function rendering a page on the server.`);
    process.exit(1);
  }

  // The entry gets the path the servers give it, starting with a single slash
  const routes = (ssr.prerender ?? ['/']).map(route => toSameOriginPath(route));
  const files = routes.map(route => resolve(clientDir, `.${toFilePath(route)}`, 'index.html'));
  const escaping = routes.find((_route, index) => !isInside(clientDir, files[index]));
  if (escaping) {
    console.error(`✖  The route ${escaping} leads outside of the build of the browser: write the path of a page of the application.`);
    process.exit(1);
  }

  for (let i = 0; i < routes.length; i++) {
    const taken = findTakenPath(clientDir, files[i]);
    if (taken) {
      console.error(`✖  The route ${routes[i]} names ${taken}, which the build of the browser holds: write the path of a page of the application.`);
      process.exit(1);
    }
  }

  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const file = files[i];
    await mkdir(dirname(file), { recursive: true });
    const page = fillPageTemplate(template, SSR_OUTLET, toRenderedPage(await render(route)));
    await writeFile(file, ssr.csp ? writeContentSecurityPolicy(page, ssr.csp) : page);
    console.log(`✔  ${route} → ${file}`);
  }
}

/**
 * Gives the path of the folder a static server reads for a route: its path decoded, as the servers decode the path of a
 * request before looking for its file, without the query string, which names no file. A path that cannot be decoded
 * stays as it is written.
 *
 * @param route - The route, as {@link toSameOriginPath} gives it.
 * @returns The path of its folder, starting with a slash.
 */
function toFilePath(route: string): string {
  const { pathname } = new URL(route, 'http://localhost');
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/**
 * Finds what the build holds where the page of a route goes: a file in place of one of its folders (`/index.html`,
 * `/favicon.ico/`), or a folder in place of its `index.html`.
 *
 * @param folder - The folder of the build of the browser.
 * @param file - The `index.html` of the route, inside the folder.
 * @returns The path taken, `undefined` when the page can be written.
 */
function findTakenPath(folder: string, file: string): string | undefined {
  if (statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
    return file;
  }

  for (let dir = dirname(file); dir !== folder; dir = dirname(dir)) {
    if (statSync(dir, { throwIfNoEntry: false })?.isFile()) {
      return dir;
    }
  }

  return undefined;
}

/**
 * Tells whether a file is inside a folder: a decoded path (`/..%2F..%2Fx`) could lead outside of it.
 *
 * @param folder - The folder.
 * @param file - The file.
 * @returns `true` when the file is inside the folder.
 */
function isInside(folder: string, file: string): boolean {
  const path = relative(folder, file);
  // A folder of the build can be named `..x`: only `..` followed by a separator leads out
  return !path.startsWith(`..${sep}`) && !isAbsolute(path);
}
