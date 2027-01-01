import { fillPageTemplate, isRedirectPage, type RenderedPage, scanElements, toRenderedPage, toSameOriginPath, writeRedirectPage } from '@xaendar/common';
import { getBasePath } from '@xaendar/common/node';
import { Command } from 'commander';
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { LocaleBuild } from '../../types/locale-build.type';
import type { RuntimeBuildPlan } from '../../types/runtime-build-plan.type';
import type { XaendarSsrConfig } from '../../types/xaendar-ssr-config.type';
import { resolveBuildConfig } from '../../utils/build-config/build-config.utils';
import { buildProject } from '../../utils/build-project/build-project.utils';
import { writeContentSecurityPolicy } from '../../utils/content-security-policy/content-security-policy.utils';
import { isInside } from '../../utils/directory/directory.utils';
import { readBuildPlan, runI18nBuild, toBasePathname, toLocaleBase, writeLocaleManifest } from '../../utils/i18n-build/i18n-build.utils';
import { findUnwritableRedirect, type PrerenderedRedirect, REDIRECT_FILES, writeRedirects, writeSitemap } from '../../utils/prerender-manifests/prerender-manifests.utils';
import { findPrerenderPaths, type PrerenderParams } from '../../utils/prerender-paths/prerender-paths.utils';
import { enterProject, readXaendarConfig, resolveSsrPaths, SSR_OUTLET } from '../../utils/xaendar-config/xaendar-config.utils';

/**
 * Creates and returns the `prerender` command (alias `p`), rendering the routes of the project into HTML files (see
 * {@link prerender}).
 *
 * The command ends its process once done, whatever the application rendered left open.
 *
 * @returns The configured `prerender` {@link Command} instance ready to be added to the root program.
 */
export function prerenderCommand(): Command {
  return new Command('prerender')
    .alias('p')
    .description('Build the project and render its routes into HTML files')
    .option('--locale <tag>', 'In a project with i18n, prerender this language only, which xaendar.json lists (default: every language)')
    .action(async ({ locale }: { readonly locale?: string }) => {
      process.once('beforeExit', exitWaiting);
      try {
        await prerender(locale);
      } finally {
        process.off('beforeExit', exitWaiting);
      }

      // What the entry of the server opened for its requests (the connections of a database, the timer of a cache) would
      // keep the process running
      process.exit(process.exitCode ?? 0);
    });
}

/**
 * What the command waits for, named by {@link exitWaiting}.
 */
let waitingFor = '';

/**
 * Exits with code `1` when nothing is left that could settle what the command waits for: Node ends such a process with
 * success, whatever pages are missing, before the time limit of the entry, whose timer keeps no process alive.
 */
function exitWaiting(): void {
  console.error(`✖  ${waitingFor} waits for a promise that never settles: nothing is left running that could settle it. Do not wait on the server for what only a browser does.`);
  process.exit(1);
}

/**
 * The path `xd prerender` renders to write `404.html`, which no route of a table names but a `**` one.
 */
const NOT_FOUND_PATH = '/__xd-not-found__';

/**
 * The key of `globalThis` holding the requests of the page being rendered that failed, which `httpRequest()` of
 * `@xaendar/http` adds: neither package depends on the other.
 */
const FAILED_REQUESTS = Symbol.for('xaendar.failedRequests');

/**
 * A page `xd prerender` wrote that the server of the application answers as it is.
 */
type PrerenderedPage = {
  /**
   * Its file, relative to the build of the browser, with `/` separators whatever the system.
   */
  file: string;
  /**
   * The status it answered, only when it is not 200.
   */
  status?: number;
  /**
   * The headers it answered, but `Set-Cookie`.
   */
  headers?: Record<string, string | string[]>;
};

/**
 * What `xd prerender` writes into the build of the server, `prerendered.json`, for the server of the application.
 */
type PrerenderManifest = {
  /**
   * The pages answering a status from 200 to 299, by route, as {@link toSameOriginPath} gives it (its query string
   * included): the server answers a request for that exact path with the file.
   */
  pages: Record<string, PrerenderedPage>;
  /**
   * The other files the command wrote, relative to the build of the browser with `/` separators (the redirect pages,
   * the pages answering 4xx, each `404.html`, the redirects of the host), which the server never serves: it renders
   * their routes, with the request.
   */
  hidden: string[];
};

/**
 * A request of a page that failed: no answer, or a status from 500.
 */
type FailedRequest = {
  /**
   * The URL, as the code of the page writes it.
   */
  readonly url: string;
  /**
   * What the request failed with.
   */
  readonly error: unknown;
};

/**
 * Describes a request that failed.
 *
 * @param request - The request.
 * @returns Its URL and the message of its error, with the one of its cause, where `fetch` tells what the network did.
 */
function describeFailure({ url, error }: FailedRequest): string {
  const { message, cause } = error instanceof Error ? error : { message: String(error), cause: undefined };
  return `the request ${url} failed (${message}${cause instanceof Error ? `: ${cause.message}` : ''})`;
}

/**
 * What the entry of the server exports for `xd prerender`.
 */
type ServerEntry = {
  /**
   * Renders a page.
   */
  readonly render?: (url: string, request?: undefined, options?: PageOptions) => Promise<string | RenderedPage>;
  /**
   * The route table of `@xaendar/router`, read with `"prerender": true`.
   */
  readonly routes?: unknown;
  /**
   * The parameters of its patterns (see `PrerenderParams`).
   */
  readonly prerenderParams?: PrerenderParams;
};

/**
 * What `render` is given for a page of a build holding every language.
 */
type PageOptions = {
  /**
   * The language of the page.
   */
  readonly locale: string;
  /**
   * The path the language is served from, unless every one has the same URLs.
   */
  readonly base?: string;
};

/**
 * The pages of a language, or the ones of a project without `i18n`.
 */
type PrerenderSite = {
  /**
   * The folder its pages are written into.
   */
  readonly folder: string;
  /**
   * What the router reads the paths of its routes from, without its last slash (`/it`), the path of the `<base href>` of its
   * page when not given: the files are written without it, the routes rendered with it.
   */
  readonly prefix?: string;
  /**
   * What `render` is given, in a build holding every language.
   */
  readonly options?: PageOptions;
};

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
 * An application served below a folder has it as the `<base href>` of its `index.html` (`/shop/`): the routes are listed
 * without it, and rendered with it (`/shop/about`), as the server and the router of the browser read them, `prerendered.json`,
 * `sitemap.xml` and the redirects name them with it, and the files are written without it (`about/index.html`).
 *
 * With `"prerender": true`, the routes are the paths of the route table the entry exports as `routes`
 * (`findPrerenderPaths`: a group, without a page of its own, gives only the ones of its nested routes), the `:name`
 * segments filled by the functions it exports as `prerenderParams`, a pattern without one left out with a warning; each
 * route holding a `**` route of its own (the table itself for one at the first level) renders a path below it that no
 * route names into the `404.html` of its folder (`404.html` at the root of the build, `en/404.html` for a `**` nested in
 * `:lang`), when it answers 404: static hosts serve the closest one. A page redirecting (a `RenderedPage` with a 3xx
 * status and a `location`) is written as a page sending the browser there (`writeRedirectPage`); a page answering 4xx is
 * written with a warning; a 5xx stops the command.
 *
 * With `redirects` in the `ssr` of `xaendar.json`, the redirects are written for the host instead, in `_redirects` (after
 * the rules the build holds already) or `redirects.json` (`writeRedirects`), and their pages are not; with `sitemap`,
 * the URL of the site, `sitemap.xml` lists the pages written but the redirects, the ones answering an error and the ones
 * asking not to be indexed (see {@link refusesIndexing}).
 *
 * Last, it writes `prerendered.json` into the build of the server (see {@link PrerenderManifest}), so that the server of
 * the application answers the pages answering 2xx with their files, with their status and their headers but
 * `Set-Cookie`, left out with a warning since every visitor would get the cookie, and never serves the other files it
 * wrote. A command stopped before writes none: the server then renders every page.
 *
 * In a project with an `i18n` section in its `xaendar.json` it does so for each language (see `planLocaleBuilds`), the
 * source one and each of `locales`, into `<dist>/<locale>`, each in a process of its own (`xd prerender --locale <tag>`: the
 * server bundles of two languages cannot share the server DOM, whose registry of custom elements one process holds once),
 * stopping at the first that fails; `--locale` prerenders that language only, in this process. Each build renders its
 * routes below its `base`, the router reading `/it/about` for the route `/about`: the pages are written without the prefix in
 * the build of the language, `prerendered.json` names them with it, as the server of the application receives them.
 *
 * In the mode `runtime` the one build renders the routes of every language in this process, one after the other, giving
 * `render` the `locale` and the `base` of each: the pages go into the folder of the language in the build of the browser, and
 * the files listing them (`prerendered.json`, `sitemap.xml`, the redirects) hold the ones of every language. With `"url": "none"`
 * the languages share their URLs, so only the pages of the source one are written.
 *
 * The routes `xaendar.json` lists are checked before the build, but for the ones naming one of its files other than `index.html`.
 *
 * Exits the process with code `1`, writing no `prerendered.json`, when the project does not render on the server, its
 * `index.html` holds no `<!--xd-ssr-->`, a route leads outside of the build of the browser or names one of its files
 * (`/index.html`, `/favicon.ico`), its entry does not export `render` (or `routes` with `"prerender": true`), a page answers
 * 5xx or throws, an `httpRequest()` of a page fails (no answer, or a 5xx), every route answers 404, a redirect `_redirects`
 * cannot hold is met, or a route names a file the command writes; also when a page, or anything before it, waits for a
 * promise that never settles (see {@link exitWaiting}).
 *
 * @param only - The language to prerender, the tag the user gave to `--locale`, every one by default.
 * @returns A promise resolving once every route is written.
 */
async function prerender(only?: string): Promise<void> {
  enterProject();
  const ssr = readXaendarConfig()?.ssr;
  if (!ssr) {
    console.error('✖  The project does not render on the server: declare "ssr": { "entry": "src/entry-server" } in its xaendar.json.');
    process.exit(1);
  }

  await runI18nBuild(async () => {
    const plan = await readBuildPlan(only);
    if (!plan) {
      await prerenderBuild(ssr);
      return;
    }

    if (plan.mode) {
      await prerenderBuild(ssr, plan);
      await writeLocaleManifest(plan);
      return;
    }

    for (let i = 0; i < plan.builds.length; i++) {
      if (only !== undefined) {
        console.log(`●  ${plan.builds[i].locale}: prerendering`);
        await prerenderBuild(ssr, plan.builds[i]);
      } else if (await prerenderInProcess(plan.builds[i].locale) !== 0) {
        process.exitCode = 1;
        return;
      }
    }

    await writeLocaleManifest(plan);
  });
}

/**
 * Prerenders a language of the project in a process of its own, the one running `xd prerender --locale <tag>`.
 *
 * @param locale - The tag of the language.
 * @returns A promise resolving to the exit code of the process, `1` for one that ends on a signal or cannot be started.
 */
function prerenderInProcess(locale: string): Promise<number> {
  return new Promise(done => {
    const child = spawn(process.execPath, [...process.execArgv, process.argv[1], 'prerender', '--locale', locale], { stdio: 'inherit' });
    child.on('error', error => {
      console.error(`✖  Cannot prerender ${locale}: ${error.message}`);
      done(1);
    });
    child.on('exit', code => done(code ?? 1));
  });
}

/**
 * Builds the project and renders its routes, as {@link prerender} describes, in one language of a project with `i18n`
 * or, without one, in none.
 *
 * @param ssr - The rendering on the server of the project.
 * @param i18n - The build of the language, or the one holding every language, `undefined` for a project without `i18n`.
 * @returns A promise resolving once every route is written.
 */
async function prerenderBuild(ssr: XaendarSsrConfig, i18n?: LocaleBuild | RuntimeBuildPlan): Promise<void> {
  waitingFor = 'The build of the project';
  // In the mode of the build, whose configuration may name another folder; below the root of the language for one
  let clientDir: string;
  if (i18n) {
    clientDir = i18n.mode ? i18n.clientDir : i18n.outDir;
  } else {
    const { root, build } = await resolveBuildConfig();
    clientDir = resolve(root, build.outDir);
  }

  const sites = listSites(clientDir, i18n);
  // What the command writes besides the pages: no route is a folder named after one of them
  const manifests = [ssr.sitemap && 'sitemap.xml', ssr.redirects && REDIRECT_FILES[ssr.redirects]].filter(name => !!name).map(name => resolve(clientDir, name as string));
  // A route written wrong in xaendar.json is told before the build, which takes longer: the ones of a table only it gives
  const listed = ssr.prerender ?? ['/'];
  let plan = listed === true ? undefined : planRoutes(listed, [], sites, manifests);

  // The entry of the server, as Vite names it: `.mjs` in a package not declaring "type": "module"
  const builtEntry = (await buildProject(undefined, i18n))!;
  // Read before any page is written: the one of the root takes the place of the template of its language
  const templates = new Array<string>();
  const bases = new Array<string>();
  for (const { folder, prefix } of sites) {
    // It holds the outlet: the build exits without it
    const template = await readFile(resolve(folder, 'index.html'), 'utf-8');
    templates.push(template);
    bases.push(prefix ?? getBasePath(template).slice(0, -1));
  }

  waitingFor = ssr.entry;
  const entry = await import(pathToFileURL(builtEntry).href) as ServerEntry;
  const render = entry.render;
  if (!render) {
    console.error(`✖  ${ssr.entry} does not export render(url): export the function rendering a page on the server.`);
    process.exit(1);
  }

  // Below the base of the application, the one of the language too, as the server is asked for it
  const renderRoute = async (route: string, base: string, options: PageOptions | undefined): Promise<RenderedPage> => {
    waitingFor = `The route ${route}`;
    const url = `${base}${route}`;
    const failed = new Array<FailedRequest>();
    Reflect.set(globalThis, FAILED_REQUESTS, failed);
    const page = await orExit(route, (async () => joinParts(toRenderedPage(await (options ? render(url, undefined, options) : render(url)))))());
    if (failed.length) {
      console.error(`✖  The route ${route} is not written: ${failed.map(describeFailure).join(', ')}. Its page would show the error to everyone.`);
      process.exit(1);
    }

    return page;
  };

  let notFound: readonly string[] = [];
  if (!plan) {
    if (!Array.isArray(entry.routes)) {
      console.error(`✖  ${ssr.entry} does not export routes, which "prerender": true reads: export the route table of the application.`);
      process.exit(1);
    }

    waitingFor = `A function of the prerenderParams ${ssr.entry} exports`;
    const { paths, skipped, notFound: prefixes } = await findPrerenderPaths(entry.routes, entry.prerenderParams ?? {});
    for (const pattern of skipped) {
      console.warn(`⚠  ${pattern} has no function in the prerenderParams ${ssr.entry} exports: its pages are not prerendered.`);
    }

    notFound = prefixes;
    plan = planRoutes([...paths], notFound, sites, manifests);
  }

  const { routes, folders, files: siteFiles } = plan;
  for (let i = 0; i < sites.length; i++) {
    refuseTakenPaths(sites[i].folder, [...routes, ...folders], siteFiles[i]);
  }

  const listedPages = new Array<string>();
  const redirects = new Array<PrerenderedRedirect>();
  const manifest: PrerenderManifest = { pages: {}, hidden: [] };
  let missing = 0;
  for (let i = 0; i < sites.length; i++) {
    const { folder, options } = sites[i];
    if (options) {
      console.log(`●  ${options.locale}: prerendering${options.base === undefined ? ' this language only, the source one: every language has the same URLs ("url": "none"), the server or the browser renders the others' : ''}`);
    }

    for (let j = 0; j < routes.length; j++) {
      const route = routes[j];
      const file = siteFiles[i][j];
      // What the server of the application is asked for
      const url = `${bases[i]}${route}`;
      const page = await renderRoute(route, bases[i], options);
      const status = page.status ?? 200;
      if (status >= 500) {
        console.error(`✖  The route ${route} answers ${status}: fix the error of its page.`);
        process.exit(1);
      }

      missing += Number(status === 404);
      if (status >= 400 && !isRedirectPage(page)) {
        console.warn(`⚠  The route ${route} answers ${status}: its page is written all the same.`);
      }

      if (isRedirectPage(page)) {
        if (ssr.redirects) {
          // The host answers it: no page sending there is written
          const redirect = { from: new URL(url, 'http://localhost').pathname, to: page.location, status };
          if (ssr.redirects === '_redirects' && findUnwritableRedirect([redirect])) {
            console.error(`✖  The redirect of the route ${route} to ${JSON.stringify(page.location)} cannot be a line of _redirects: it holds a space or a line break, or its path reads there as a pattern (*, :name). Encode the URL it redirects to, or leave the route out.`);
            process.exit(1);
          }

          redirects.push(redirect);
          console.log(`✔  ${route} → ${page.location} (${status})`);
          // The index.html of the build is there already, holding the outlet: its page is written all the same
          if (file !== resolve(folder, 'index.html')) {
            continue;
          }
        }
      }

      const html = await orExit(route, writePage(file, templates[i], page, ssr.csp));
      if (ssr.sitemap && status < 400 && !isRedirectPage(page) && !refusesIndexing(html, page.headers)) {
        listedPages.push(url);
      }

      console.log(`✔  ${route} → ${file}`);
      if (isRedirectPage(page) || status < 200 || status >= 300) {
        manifest.hidden.push(toManifestPath(clientDir, file));
      } else {
        manifest.pages[url] = toPrerenderedPage(route, toManifestPath(clientDir, file), page);
      }
    }
  }

  // Not one wrong route: the application reads its paths from another base than the one of its pages
  if (missing && missing === routes.length * sites.length) {
    console.error(`✖  Every route answers 404, rendered below ${bases[0]}/: give the options of renderPage() in ${ssr.entry} that base, or list routes of the application.`);
    process.exit(1);
  }

  if (redirects.length) {
    const file = resolve(clientDir, REDIRECT_FILES[ssr.redirects!]);
    await writeFile(file, writeRedirects(ssr.redirects!, redirects, await readFile(file, 'utf-8').catch(() => '')));
    manifest.hidden.push(toManifestPath(clientDir, file));
    console.log(`✔  ${redirects.length} redirect(s) → ${file}`);
  }

  if (ssr.sitemap) {
    const file = resolve(clientDir, 'sitemap.xml');
    await writeFile(file, writeSitemap(ssr.sitemap, listedPages));
    console.log(`✔  ${listedPages.length} page(s) → ${file}`);
  }

  // Each folder was checked above with the ones of the pages: inside of the build, never one of its files. Each prefix
  // names a folder of its own: the table gives each once, and none holds a dot segment.
  for (let i = 0; i < sites.length; i++) {
    const { folder, options } = sites[i];
    for (const pattern of notFound) {
      const path = toSameOriginPath(pattern || '/').replace(/\/$/, '');
      const file = resolve(folder, `.${toFilePath(path || '/')}`, '404.html');
      const route = `${path}${NOT_FOUND_PATH}`;
      const page = await renderRoute(route, bases[i], options);
      if (page.status === 404) {
        await orExit(route, writePage(file, templates[i], page, ssr.csp));
        manifest.hidden.push(toManifestPath(clientDir, file));
        console.log(`✔  ${path}/404 → ${file}`);
      } else {
        console.warn(`⚠  ${route} answers ${page.status ?? 200}, not 404: another route than ** matches it, so ${path || '/'} gets no 404.html.`);
      }
    }
  }

  // Written last: a command stopped before leaves none, and the server renders every page
  const manifestFile = resolve((i18n?.mode ? undefined : i18n?.serverOutDir) ?? resolveSsrPaths(ssr).outDir, 'prerendered.json');
  await writeFile(manifestFile, JSON.stringify(manifest, null, 2));
  console.log(`✔  ${Object.keys(manifest.pages).length} page(s) → ${manifestFile}`);
}

/**
 * Lists what the command writes pages for: each language of a build holding them all, in its folder, the source one alone when
 * they share their URLs, or else the build itself.
 *
 * @param clientDir - The folder of the build of the browser.
 * @param i18n - The build of the language, or the one holding every language, `undefined` for a project without `i18n`.
 * @returns The languages, or the build.
 */
function listSites(clientDir: string, i18n: LocaleBuild | RuntimeBuildPlan | undefined): PrerenderSite[] {
  if (!i18n?.mode) {
    return [{ folder: clientDir, prefix: i18n && toBasePathname(i18n.base).slice(0, -1) }];
  }

  const { url, sourceLocale, locales } = i18n;
  if (url === 'none') {
    return [{ folder: clientDir, options: { locale: sourceLocale } }];
  }

  return locales.map(locale => {
    const base = toBasePathname(toLocaleBase(i18n.base, locale));
    return { folder: resolve(clientDir, locale), prefix: base.slice(0, -1), options: { locale, base } };
  });
}

/**
 * Gives the routes of the pages with the files they are written into, told from their text alone, so that the ones
 * `xaendar.json` lists are checked before the build.
 *
 * Exits the process with code `1` for a route holding a dot segment, or that {@link findRouteFiles} refuses.
 *
 * @param listed - The routes, as they are listed or as `findPrerenderPaths` gives them.
 * @param notFound - The paths of the routes holding a `**` route, whose folder gets a `404.html`.
 * @param sites - What the command writes pages for.
 * @param manifests - The other files the command writes.
 * @returns The routes, the folders of a `404.html` that are the page of no route, and, for each site, the files of the first
 *   ones, then of the others.
 */
function planRoutes(listed: readonly string[], notFound: readonly string[], sites: readonly PrerenderSite[], manifests: readonly string[]): { readonly routes: string[], readonly folders: string[], readonly files: string[][] } {
  // A dot segment (a parameter `..` taken from data) is resolved by the URL below: its page would be the one of another route
  const climbing = [...listed, ...notFound].find(path => holdsDotSegment(path));
  if (climbing !== undefined) {
    console.error(`✖  The route ${climbing} holds a dot segment (. or ..): its page would be written as the one of another route. Leave such values out of the paths to prerender.`);
    process.exit(1);
  }

  // The entry gets the path the servers give it, starting with a single slash
  const routes = listed.map(route => toSameOriginPath(route));
  // The folder of a 404.html is checked as the ones of the pages, among which a group of routes has none
  const pages = new Set(routes);
  const folders = notFound.map(path => toSameOriginPath(path || '/')).filter(path => !pages.has(path));
  return { routes, folders, files: sites.map(({ folder }) => findRouteFiles(folder, [...routes, ...folders], manifests)) };
}

/**
 * Gives the file of the page of each route.
 *
 * Exits the process with code `1` for a route leading outside of the folder, or whose page another one, the `index.html` of
 * the build, or another file of the command is written in place of.
 *
 * @param folder - The folder of the build of the browser, or the one of a language in it.
 * @param routes - The routes, as {@link toSameOriginPath} gives them.
 * @param manifests - The other files the command writes.
 * @returns The files, in the order of the routes.
 */
function findRouteFiles(folder: string, routes: readonly string[], manifests: readonly string[]): string[] {
  const files = routes.map(route => resolve(folder, `.${toFilePath(route)}`, 'index.html'));
  const escaping = routes.find((_route, index) => !isInside(files[index], folder));
  if (escaping) {
    console.error(`✖  The route ${escaping} leads outside of the build of the browser: write the path of a page of the application.`);
    process.exit(1);
  }

  // A parameter taken from data (`../`, encoded by `prerenderParams` as `..%2F`) would write its page over another one
  const misleading = routes.find(route => !namesItsFolder(route));
  if (misleading) {
    console.error(`✖  The route ${misleading} holds a segment that is an encoded slash, backslash or NUL, or on Windows a colon: its page would be written into the folder of another route. Leave such values out of the paths to prerender.`);
    process.exit(1);
  }

  refuseSharedFiles(routes, files, files);
  // The one file every build holds
  const template = resolve(folder, 'index.html');
  const holding = files.findIndex(file => file.startsWith(template + sep));
  if (holding !== -1) {
    exitTaken(routes[holding], template);
  }

  const naming = routes.find((_route, index) => manifests.some(manifest => files[index].startsWith(manifest + sep)));
  if (naming) {
    console.error(`✖  The route ${naming} names a file xd prerender writes (sitemap.xml, or the redirects of the host): write the path of a page of the application.`);
    process.exit(1);
  }

  return files;
}

/**
 * Exits the process with code `1` for two routes whose pages are written into the same file.
 *
 * @param routes - The routes, as {@link toSameOriginPath} gives them.
 * @param files - The files of their pages, in the same order.
 * @param keys - What tells each file from the others, in the same order.
 */
function refuseSharedFiles(routes: readonly string[], files: readonly string[], keys: readonly string[]): void {
  const written = new Map<string, string>();
  for (let i = 0; i < routes.length; i++) {
    const other = written.get(keys[i]);
    if (other !== undefined) {
      console.error(`✖  The routes ${other} and ${routes[i]} are written into the same file, ${files[i]}: list one of them.`);
      process.exit(1);
    }

    written.set(keys[i], routes[i]);
  }
}

/**
 * Exits the process with code `1` for a route whose page would take the place of a file of the build (see
 * {@link findTakenPath}), or of the one of another route in a folder ignoring the case, both known once it is built.
 *
 * @param folder - The folder of the build of the browser, or the one of a language in it.
 * @param routes - The routes, as {@link toSameOriginPath} gives them.
 * @param files - The files of their pages, in the same order.
 */
function refuseTakenPaths(folder: string, routes: readonly string[], files: readonly string[]): void {
  // Found under another case, the template tells that the folder ignores it (Windows, macOS): /users/Bob and /users/bob are one file
  if (existsSync(resolve(folder, 'INDEX.HTML'))) {
    refuseSharedFiles(routes, files, files.map(file => file.normalize('NFC').toLowerCase()));
  }

  for (let i = 0; i < routes.length; i++) {
    const taken = findTakenPath(folder, files[i]);
    if (taken) {
      exitTaken(routes[i], taken);
    }
  }
}

/**
 * Exits the process with code `1` for a route whose page would take the place of a file of the build.
 *
 * @param route - The route.
 * @param taken - The path of the file.
 */
function exitTaken(route: string, taken: string): never {
  console.error(`✖  The route ${route} names ${taken}, which the build of the browser holds: write the path of a page of the application.`);
  process.exit(1);
}

/**
 * Gives what the server of the application answers for a page: its file, its status when it is not 200, and its
 * headers but `Set-Cookie`, which the server would send to every visitor (a session, a token), left out with a warning.
 *
 * @param route - The route of the page.
 * @param file - Its file, as {@link toManifestPath} gives it.
 * @param page - The page.
 * @returns The page of `prerendered.json`.
 */
function toPrerenderedPage(route: string, file: string, page: RenderedPage): PrerenderedPage {
  const prerendered: PrerenderedPage = { file };
  if (page.status !== undefined && page.status !== 200) {
    prerendered.status = page.status;
  }

  const headers = Object.entries(page.headers ?? {});
  const kept = headers.filter(([name]) => name.toLowerCase() !== 'set-cookie');
  if (kept.length < headers.length) {
    console.warn(`⚠  The route ${route} sets a cookie while prerendered: the server would send it to every visitor; it is left out.`);
  }

  if (kept.length) {
    prerendered.headers = Object.fromEntries(kept);
  }

  return prerendered;
}

/**
 * Gives the path of a file the command wrote as `prerendered.json` holds it: relative to the build of the browser,
 * with `/` separators, so that a manifest written on Windows is read on any system.
 *
 * @param clientDir - The folder of the build of the browser.
 * @param file - The file, inside the folder.
 * @returns Its path.
 */
function toManifestPath(clientDir: string, file: string): string {
  return relative(clientDir, file).split(sep).join('/');
}

/**
 * Waits for the page of a route, rendered or written. Exits the process with code `1` when it fails, naming the route, which the
 * error alone does not tell.
 *
 * @template Result - What the work gives.
 * @param route - The route.
 * @param work - What is done for its page.
 * @returns A promise resolving to what the work gives.
 */
async function orExit<Result>(route: string, work: Promise<Result>): Promise<Result> {
  return work.catch((error: unknown) => {
    // The route is no part of the format, where a `%c` of its own would hide the error
    console.error('✖  The page of the route %s cannot be written: fix its error, below.', route, error);
    process.exit(1);
  });
}

/**
 * Joins the parts of a page an entry streams (`renderToStream`) to its HTML, which a file holds whole.
 *
 * @param page - The page.
 * @returns A promise resolving to the page without stream.
 */
async function joinParts(page: RenderedPage): Promise<RenderedPage> {
  if (!page.stream) {
    return page;
  }

  const { stream, ...whole } = page;
  let { html } = page;
  for await (const part of stream) {
    html += part;
  }

  return { ...whole, html };
}

/**
 * Writes a page into its file: a redirect as a page sending the browser to its location, any other page into the
 * template, with the policy of the project.
 *
 * @param file - The file.
 * @param template - The `index.html` of the build.
 * @param page - The page.
 * @param csp - The `Content-Security-Policy` of the project.
 * @returns A promise resolving to the HTML of the page, without that policy.
 */
async function writePage(file: string, template: string, page: RenderedPage, csp: string | undefined): Promise<string> {
  const html = isRedirectPage(page) ? writeRedirectPage(page.location) : fillPageTemplate(template, SSR_OUTLET, page);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, csp ? writeContentSecurityPolicy(html, csp) : html);
  return html;
}

/**
 * The directives of a `robots` meta or of an `X-Robots-Tag` header asking the search engines to leave the page out.
 */
const NO_INDEX = /(?:^|,)\s*(?:noindex|none)\s*(?:,|$)/i;

/**
 * Tells whether a page asks every search engine not to index it, with its `<meta name="robots">`, the one of the template
 * included, or with its `X-Robots-Tag` header: a sitemap listing it would ask the opposite.
 *
 * @param html - The HTML of the page.
 * @param headers - The headers it answers.
 * @returns `true` when the page is not to be indexed.
 */
function refusesIndexing(html: string, headers: RenderedPage['headers'] = {}): boolean {
  return Object.entries(headers).some(([name, value]) => name.toLowerCase() === 'x-robots-tag' && [value].flat().some(directives => NO_INDEX.test(directives)))
    || scanElements(html).some(({ name, attributes }) => name === 'meta' && attributes.get('name')?.value.toLowerCase() === 'robots' && NO_INDEX.test(attributes.get('content')?.value ?? ''));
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
 * Tells whether the path of a route listed holds a dot segment, written or encoded (`..`, `%2e%2e`, `.%2E`): the URL
 * the route is read as resolves it, so `/users/..` would be rendered and written as `/`.
 *
 * @param path - The path, as it is listed or as `prerenderParams` filled it.
 * @returns `true` when a segment of its path is `.` or `..`.
 */
function holdsDotSegment(path: string): boolean {
  const end = path.search(/[?#]/);
  return (end === -1 ? path : path.slice(0, end)).split(/[/\\]/).some(segment => /^(?:\.|%2e){1,2}$/i.test(segment));
}

/**
 * Tells whether each segment of the path of a route names a folder of its own once decoded, as {@link toFilePath}
 * decodes it: a segment holding an encoded slash or backslash, or a NUL, is read as other folders, so the page would be written in place of the one of another route.
 * So is one holding a colon on Windows, where it names a stream (`one::$INDEX_ALLOCATION` is the folder `one`).
 *
 * @param route - The route, as {@link toSameOriginPath} gives it.
 * @returns `false` when a segment leads to another folder.
 */
function namesItsFolder(route: string): boolean {
  const { pathname } = new URL(route, 'http://localhost');
  return pathname.split('/').every(segment => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      // Not decoded by `toFilePath` either: the segment stays as it is written
      return true;
    }

    return !(process.platform === 'win32' ? /[/\\\0:]/ : /[/\\\0]/).test(decoded);
  });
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

  for (let dir = dirname(file); dir.length > folder.length; dir = dirname(dir)) {
    if (statSync(dir, { throwIfNoEntry: false })?.isFile()) {
      return dir;
    }
  }

  return undefined;
}
