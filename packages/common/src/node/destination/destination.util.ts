import { readFile } from 'node:fs/promises';
import type { IncomingHttpHeaders } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { _readFailedPageCookies } from '../../utils/failed-page/failed-page.util';
import { matchLocale, negotiateLocale } from '../../utils/locale/locale.util';
import { type RenderedPage, toPageRequest } from '../../utils/rendered-page/rendered-page.util';
import { getBasePath } from '../base-path/base-path.util';
import { toFileKey } from '../build-file/build-file.util';
import { FailedPage } from '../failed-page/failed-page.model';
import { OUTLET } from '../page-answer/page-answer.util';
import type { Destination, PageRenderer, PageTarget, RenderLocale, Site } from '../types/destination.type';
import type { LocaleManifest } from '../types/locale-manifest.type';
import type { PrerenderManifest } from '../types/prerender-manifest.type';
import { createWorkerRenderer } from '../worker-renderer/worker-renderer.util';

/**
 * The cookie remembering the language the user chose, read when the URLs do not tell the one of a page.
 */
const LOCALE_COOKIE = /(?:^|;)\s*locale=([^;\s]+)/;

/**
 * Finds where a request leads, from its path, its query string and its headers.
 */
type DestinationFinder = (pathname: string, search: string, headers: IncomingHttpHeaders) => Destination | Promise<Destination>;

/**
 * Reads what `xd build` wrote and gives where each request leads, as `i18n.json` says: into the build of a project in one
 * language, into the one holding every language, or into the build of the language its path is below.
 *
 * @param dist - The folder of the build.
 * @returns A promise resolving to the function finding where a request leads.
 */
export async function createDestinationFinder(dist: string): Promise<DestinationFinder> {
  const manifest = await readIfPresent(join(dist, 'i18n.json'));
  if (!manifest) {
    return createSingleFinder(dist);
  }

  const { base, ...rest }: LocaleManifest = JSON.parse(manifest.toString('utf-8'));
  const plan = { ...rest, base: base.endsWith('/') ? base : `${base}/` };
  return plan.mode === 'runtime' ? createRuntimeFinder(dist, plan) : createLocaleFinder(dist, plan);
}

/**
 * Leads the requests into the build of a project in one language: the paths below its `<base href>` to its files and its pages, the
 * others to its files alone, which the pages load from the root of the origin when the `base` of Vite is not that path.
 *
 * @param dist - The folder of the build.
 * @returns The function finding where a request leads.
 */
async function createSingleFinder(dist: string): Promise<DestinationFinder> {
  const files = await createSite(dist, '/', [''], await importRenderer(dist, 'render(url)'));
  const template = files.templates[0].toString('utf-8');
  const base = getBasePath(template);
  const outside: Destination = { site: files };
  const inside: Destination = { site: { ...files, prefix: base }, page: { template, prerendered: true } };
  return (pathname, search) => redirectToBase(pathname, search, base) ?? (pathname.startsWith(base) ? inside : outside);
}

/**
 * Leads each request into the one build holding every language, in the language its path is below, or, when the URLs do not tell
 * it, in the one the user chose, which a cookie remembers, or the one their browser prefers. A path below no language names a
 * file the languages share.
 *
 * @param dist - The folder of the build.
 * @param manifest - The languages.
 * @returns The function finding where a request leads.
 */
async function createRuntimeFinder(dist: string, manifest: LocaleManifest): Promise<DestinationFinder> {
  const { base, locales, sourceLocale } = manifest;
  const prefixed = manifest.url === 'prefix';
  const site = await createSite(dist, base, prefixed ? locales : [''], await importRenderer(dist, 'render(url, request, options)'));
  // With a prefix each language is below its own base
  const root = prefixed ? base : getBasePath(site.templates[0].toString('utf-8'));
  const pages = new Map(locales.map((locale, index): [string, PageTarget] => [locale, prefixed
    ? { template: site.templates[index].toString('utf-8'), prerendered: true, locale: { locale, base: `${base}${locale}/` } }
    // The file of a page has one language, the source one
    : { template: site.templates[0].toString('utf-8'), prerendered: locale === sourceLocale, locale: { locale }, vary: 'Cookie, Accept-Language' }]));
  return (pathname, search, headers) => {
    if (prefixed) {
      const locale = findLocale(pathname, manifest);
      return redirectToLocale(pathname, search, headers, manifest) ?? { site, page: locale === undefined ? undefined : pages.get(locale) };
    }

    const redirect = redirectToBase(pathname, search, root);
    if (redirect || !pathname.startsWith(root)) {
      return redirect ?? { site };
    }

    const chosen = LOCALE_COOKIE.exec(headers.cookie ?? '')?.[1];
    return { site, page: pages.get((chosen && matchLocale(chosen, locales)) || negotiateLocale(headers['accept-language'], locales, sourceLocale)) };
  };
}

/**
 * Leads each request into the build of the language its path is below, looked for when its first request comes and kept: nothing is
 * shared between two languages, whose entries run each in a worker of its own.
 *
 * @param dist - The folder of the builds, which holds a folder for each language.
 * @param manifest - The languages.
 * @returns The function finding where a request leads, which rejects for a language that is not built: the next request looks again.
 */
function createLocaleFinder(dist: string, manifest: LocaleManifest): DestinationFinder {
  const destinations = new Map<string, Promise<Destination>>();
  return (pathname, search, headers) => {
    const redirect = redirectToLocale(pathname, search, headers, manifest);
    if (redirect) {
      return redirect;
    }

    const locale = findLocale(pathname, manifest);
    if (locale === undefined) {
      return { status: 404 };
    }

    let destination = destinations.get(locale);
    if (!destination) {
      const render = createWorkerRenderer(join(dist, locale, 'server/entry-server.js'), `dist/${locale}/server/entry-server.js`);
      destination = createSite(join(dist, locale), `${manifest.base}${locale}/`, [''], render)
        .then(site => ({ site, page: { template: site.templates[0].toString('utf-8'), prerendered: true } }));
      destinations.set(locale, destination);
      destination.catch(() => destinations.delete(locale));
    }

    return destination;
  };
}

/**
 * Redirects the folder an application is served below, asked for without its slash, to the one with it, the page of `/`.
 *
 * @param pathname - The path of the request.
 * @param search - Its query string, kept.
 * @param base - The path the application is served below, with its slashes.
 * @returns The redirect, `undefined` for any other path.
 */
function redirectToBase(pathname: string, search: string, base: string): Destination | undefined {
  return `${pathname}/` === base ? { status: 308, headers: { Location: `${base}${search}` } } : undefined;
}

/**
 * Redirects the root of an application whose URLs tell the language, with its slash or without, to the one the visitor prefers,
 * which the answer depends on, and the path of a language without its slash to the one with it.
 *
 * @param pathname - The path of the request.
 * @param search - Its query string, kept.
 * @param headers - Its headers.
 * @param manifest - The languages.
 * @returns The redirect, `undefined` for any other path.
 */
function redirectToLocale(pathname: string, search: string, headers: IncomingHttpHeaders, { base, locales, sourceLocale }: LocaleManifest): Destination | undefined {
  if (pathname === base || `${pathname}/` === base) {
    const locale = negotiateLocale(headers['accept-language'], locales, sourceLocale);
    return { status: 302, headers: { Location: `${base}${locale}/${search}`, Vary: 'Accept-Language' } };
  }

  return locales.some(locale => pathname === `${base}${locale}`) ? { status: 308, headers: { Location: `${pathname}/${search}` } } : undefined;
}

/**
 * Finds the language a path is below.
 *
 * @param pathname - The path of the request.
 * @param manifest - The languages.
 * @returns The language, `undefined` for a path below none.
 */
function findLocale(pathname: string, { base, locales }: LocaleManifest): string | undefined {
  return locales.find(locale => pathname.startsWith(`${base}${locale}/`));
}

/**
 * Reads what the server answers with from a build: the templates of its pages, the copies of `index.html` `xd build` writes into
 * the build of the server, and the pages `xd prerender` wrote, none when the build ran again since.
 *
 * @param dist - The folder holding `client` and `server`.
 * @param prefix - The path the files are served below.
 * @param folders - The folders of the templates in the build of the server, `''` for the build itself.
 * @param render - Renders its pages.
 * @returns A promise resolving to the site, rejecting when a template is missing or holds no outlet, or a file cannot be read.
 */
async function createSite(dist: string, prefix: string, folders: readonly string[], render: PageRenderer): Promise<Site> {
  const clientDir = join(dist, 'client');
  const serverDir = join(dist, 'server');
  const templates = new Array<Buffer>();
  for (const folder of folders) {
    let path = join(serverDir, folder, 'index.html');
    let template = await readIfPresent(path);
    if (!template) {
      // The index.html of a build without the copy (Vite alone), which holds no page prerendered
      path = join(clientDir, folder, 'index.html');
      template = await readFile(path);
    }

    if (!template.includes(OUTLET)) {
      throw new Error(`${path} holds no ${OUTLET}: write it where the page renders its root component, and keep the comments of the page if it is minified`);
    }

    templates.push(template);
  }

  const prerendered = await readIfPresent(join(serverDir, 'prerendered.json'));
  const { pages = {}, hidden = [] }: PrerenderManifest = prerendered ? JSON.parse(prerendered.toString('utf-8')) : {};
  const hiddenFiles = [...folders.map(folder => join(folder, 'index.html')), ...Object.values(pages).map(page => page.file), ...hidden];
  return { prefix, clientDir, templates, hiddenFiles: new Set(hiddenFiles.map(file => toFileKey(join(clientDir, file)))), prerendered: new Map(Object.entries(pages)), render };
}

/**
 * Imports the entry of a build in this process. One without `render` is refused: every page would fail, and the rendering on the
 * server would be off without notice.
 *
 * @param dist - The folder of the build.
 * @param signature - The signature of the function the entry must export, for the message of the error.
 * @returns A promise resolving to the function rendering a page.
 */
async function importRenderer(dist: string, signature: string): Promise<PageRenderer> {
  const { render }: { render?: (url: string, request: Request, locale?: RenderLocale) => Promise<string | RenderedPage> } = await import(/* @vite-ignore */ pathToFileURL(join(dist, 'server/entry-server.js')).href);
  if (!render) {
    throw new Error(`dist/server/entry-server.js does not export ${signature}: export the function rendering a page on the server from src/entry-server.ts`);
  }

  return async (url, headers, left, locale) => {
    const request = toPageRequest(url, headers, undefined, left);
    try {
      return await render(url, request, locale);
    } catch (error) {
      const cookies = _readFailedPageCookies(request);
      throw cookies ? new FailedPage(error, cookies) : error;
    }
  };
}

/**
 * Reads a file a build may lack.
 *
 * @param path - The absolute path of the file.
 * @returns A promise resolving to its content, `undefined` when there is none, rejecting when it cannot be read.
 */
async function readIfPresent(path: string): Promise<Buffer | undefined> {
  return readFile(path).catch((error: NodeJS.ErrnoException) => error.code === 'ENOENT' ? undefined : Promise.reject(error));
}
