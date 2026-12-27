import type { PageVersion } from '../types/page-version.type';
import type { WorkerConfig } from '../types/worker-config.type';
import type { WorkerScope } from '../types/worker-scope.type';

/**
 * What the names of the caches start with, followed by the path of the application and the version: several applications, or
 * one for each language, share the caches of an origin.
 */
const PREFIX = 'pwa';

/**
 * The entry of a cache listing the hash of each file it holds, by URL.
 */
const LIST = 'pwa-files';

/**
 * How the files are looked up: a server answering with `Vary` tells how it negotiates, not another content.
 */
const MATCH: CacheQueryOptions = { ignoreVary: true };

/**
 * A version stored whole.
 */
type StoredVersion = {
  /**
   * The name of its cache.
   */
  readonly key: string;
  readonly cache: Cache;
  /**
   * The hash of each of its files, by URL.
   */
  readonly files: Readonly<Record<string, string>>;
};

/**
 * Runs the service worker the plugin writes: it stores the files of a version when it is installed, answers with them, and
 * keeps the ones of the version before it for the pages opened with it. It takes over at once, since those pages find their
 * files: they are told of the new version (see `registerServiceWorker`) and choose when to load it.
 *
 * Only the pages and the files of the build are answered: the requests of the application for its data are left alone.
 *
 * @param scope - The global scope of the worker.
 * @param config - What the build tells about its version.
 */
export function runServiceWorker(scope: WorkerScope, { version, files: hashes, assets, pages, offline, serverPaths, excludedPages }: WorkerConfig): void {
  const { caches } = scope;
  const base = readBase(scope);
  const prefix = cachePrefix(base);
  const name = `${prefix}${version}`;
  const listUrl = new URL(LIST, base).href;
  const files = new Map(Object.entries(hashes).map(([url, hash]) => [new URL(url, base).href, hash]));
  const folders = assets.map(folder => new URL(folder, base).href);
  const offlineUrl = offline && new URL(offline, base).href;
  const excluded = new Set(excludedPages.map(url => new URL(url, base).href));
  const patterns = serverPaths.map(pattern => new RegExp(pattern));

  /**
   * Lists the caches made before the one of this version, from the oldest: a later one is of a version being installed.
   *
   * @returns Their names.
   */
  const listEarlier = async (): Promise<string[]> => {
    const keys = (await caches.keys()).filter(key => key.startsWith(prefix));
    return keys.includes(name) ? keys.slice(0, keys.indexOf(name)) : keys;
  };

  /**
   * Finds the version before this one: the last one stored whole, since an installation interrupted, by the browser being closed,
   * leaves a cache without its list.
   *
   * @returns The version, `undefined` when this one is the first.
   */
  const findPrevious = async (): Promise<StoredVersion | undefined> => {
    for (const key of (await listEarlier()).reverse()) {
      const cache = await caches.open(key);
      const list = await cache.match(listUrl);
      if (list) {
        return { key, cache, files: await list.json() };
      }
    }

    return undefined;
  };

  /**
   * Reads a file of this version.
   *
   * @param url - Its URL.
   * @returns The file, `undefined` when the browser removed it.
   */
  const read = async (url: string): Promise<Response | undefined> => (await caches.open(name)).match(url, MATCH);

  /**
   * Finds the page of the application a URL shows: the file of its own, which servers answer without its `.html` too (`/about`), else the
   * `index.html` of the closest folder, since a build may hold several (`it/index.html`, one for each language).
   *
   * @param url - The URL, without its query.
   * @returns The URL of the page, stored or not, the root of the application when no folder above has one.
   */
  const findPage = (url: string): string => {
    const isPage = (page: string): boolean => files.has(page) || excluded.has(page);
    let folder = url.replace(/\/?$/, '/');
    const page = [url, `${folder.slice(0, -1)}.html`].find(isPage);
    if (page) {
      return page;
    }

    while (folder.length > base.length && !isPage(folder)) {
      folder = new URL('..', folder).href;
    }

    return folder;
  };

  /**
   * Finds the page an application with none at its root opens at, when the server, which would tell, cannot be reached: the one of
   * a language of the user, else the first.
   *
   * @returns The URL of the page.
   */
  const findHome = (): string => {
    const folders = Array.from(files.keys()).filter(url => url.endsWith('/'));
    const languages = scope.navigator.languages.flatMap(language => [language, language.split('-')[0]]).map(language => new URL(`${language}/`, base).href);
    return languages.find(url => files.has(url)) ?? folders[0];
  };

  /**
   * Tells whether a request may be for a file of the version before this one, which only its cache would tell, too late to leave the
   * request to the browser.
   *
   * @param url - The URL asked for.
   * @param destination - What the file is for, empty for a `fetch()` of the application.
   * @returns Whether it is a script or a stylesheet, or the file is in a folder of the ones of the build.
   */
  const isBuilt = (url: string, destination: string): boolean => url.startsWith(base)
    // The version before may have written its modules in folders this one does not have
    && (/^(?:script|style)$/.test(destination) || folders.some(folder => url.startsWith(folder)
      // The root holds the pages and the paths of an API too
      && (folder !== base || (destination !== '' && url.lastIndexOf('/') < base.length))));

  /**
   * Stores the files of this version: the ones the version before it has are copied, the others downloaded.
   */
  const install = async (): Promise<void> => {
    // What an installation interrupted left, or this very version before the one a release took back
    await caches.delete(name);
    const previous = await findPrevious();
    const cache = await caches.open(name);
    try {
      await Promise.all(Array.from(files, async ([url, hash]) => {
        const copy = previous?.files[url] === hash ? await previous.cache.match(url, MATCH) : undefined;
        await cache.put(url, copy ?? await download(scope, url, hash));
      }));
      // Response.json() is missing in Safari 16
      await cache.put(listUrl, new Response(JSON.stringify(Object.fromEntries(files))));
    } catch (error) {
      await caches.delete(name);
      throw error;
    }

    await scope.skipWaiting();
  };

  /**
   * Removes the versions before the previous one, and the ones never stored whole, then takes over the pages.
   */
  const activate = async (): Promise<void> => {
    const previous = await findPrevious();
    await Promise.all((await listEarlier()).filter(key => key !== previous?.key).map(key => caches.delete(key)));
    const { navigationPreload } = scope.registration;
    // The page is asked for while the worker starts, when it only passes it on
    await (offlineUrl ? navigationPreload?.enable() : navigationPreload?.disable());
    await scope.clients.claim();
  };

  /**
   * Compares the version of a page with this one.
   *
   * @param scripts - The URLs of the modules of the page.
   * @returns Which one the page is of.
   */
  const compare = async (scripts: readonly string[]): Promise<PageVersion> => {
    const urls = scripts.map(url => toBuildUrl(new URL(url)));
    if (urls.every(url => files.has(url))) {
      return 'same';
    }

    const previous = await findPrevious();
    return previous && urls.every(url => url in previous.files) ? 'older' : 'unknown';
  };

  scope.addEventListener('install', event => event.waitUntil(install()));
  scope.addEventListener('activate', event => event.waitUntil(activate()));
  scope.addEventListener('message', event => {
    const { data, ports } = event;
    if (data?.type === 'pwa:version') {
      event.waitUntil(compare(data.scripts).then(answer => ports[0].postMessage(answer)));
    }
  });
  scope.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') {
      return;
    }

    const address = new URL(request.url);
    const { search } = address;
    const url = toBuildUrl(address);
    if (request.mode === 'navigate') {
      if (pages === 'network') {
        if (offlineUrl) {
          event.respondWith((async () => {
            try {
              return await event.preloadResponse ?? await scope.fetch(request);
            } catch (error) {
              return await read(offlineUrl) ?? Promise.reject(error);
            }
          })());
        }

        return;
      }

      const path = url.slice(base.length).replace(/\/$/, '');
      if (patterns.some(pattern => pattern.test(path))) {
        return;
      }

      const file = findPage(url);
      if (excluded.has(file)) {
        return;
      }

      event.respondWith((async () => {
        // A path like the one of a file (`report.pdf`) may be one the build does not know
        if (!files.has(file) || (file !== url && /\.[^/]*$/.test(path))) {
          try {
            return await scope.fetch(request);
          } catch {
            // Without the network it is a page of the application
            if (!files.has(file)) {
              return Response.redirect(findHome());
            }
          }
        }

        const page = await read(file);
        // As a server does: the relative URLs of the page start from its folder
        return page && file === `${url}/` ? Response.redirect(`${file}${search}`) : page ?? scope.fetch(request);
      })());
      return;
    }

    // A part of a file (a video) is no answer to store nor one the stored file is
    if (search || request.headers.has('range')) {
      return;
    }

    if (files.has(url)) {
      event.respondWith((async () => await read(url) ?? scope.fetch(request))());
    } else if (isBuilt(url, request.destination)) {
      event.respondWith((async () => {
        const previous = await findPrevious();
        return await previous?.cache.match(url, MATCH) ?? scope.fetch(request);
      })());
    }
  });
}

/**
 * Runs the service worker of an application giving it up: it removes what the ones before it stored, then itself. The pages opened
 * with them are told of a new version, which they load from the server.
 *
 * @param scope - The global scope of the worker.
 */
export function removeServiceWorker(scope: WorkerScope): void {
  const { caches } = scope;
  const prefix = cachePrefix(readBase(scope));
  scope.addEventListener('install', event => event.waitUntil(scope.skipWaiting()));
  scope.addEventListener('activate', event => event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(key => key.startsWith(prefix)).map(key => caches.delete(key)));
    await scope.registration.unregister();
  })()));
  scope.addEventListener('message', ({ data, ports }) => {
    if (data?.type === 'pwa:version') {
      // A page of this version registers no worker, so it does not ask
      ports[0].postMessage('older');
    }
  });
}

/**
 * Gives the folder of the worker, which holds the application.
 *
 * @param scope - The global scope of the worker.
 * @returns Its URL, ending with `/` and written as the ones of the build.
 */
function readBase(scope: WorkerScope): string {
  return toBuildUrl(new URL('.', scope.location.href));
}

/**
 * Writes the URL of a file as the build does. A browser asks for it with the characters below encoded or not, as the page holds them:
 * `encodeURI`, which Vite and the plugin use, encodes them, the browser does not.
 *
 * @param url - The URL, as the browser gives it.
 * @returns The URL with those characters encoded, without its query.
 */
function toBuildUrl({ origin, pathname }: URL): string {
  return `${origin}${pathname.replace(/[[\]^|]/g, encodeURIComponent)}`;
}

/**
 * Gives what the names of the caches of an application start with.
 *
 * @param base - The URL of the application.
 * @returns The start of the names, its path between separators: `/` is not the start of `/it/`.
 */
function cachePrefix(base: string): string {
  return `${PREFIX}|${new URL(base).pathname}|`;
}

/**
 * Downloads a file of the build.
 *
 * @param scope - The global scope of the worker.
 * @param url - The URL of the file.
 * @param hash - The hash of its content in the build.
 * @returns The answer, to be stored.
 * @throws When the server does not answer with that very file, so that the version is not installed: the browser tries again later,
 *   and the one before it goes on.
 */
async function download(scope: WorkerScope, url: string, hash: string): Promise<Response> {
  const response = await scope.fetch(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Cannot store ${url}: the server answered ${response.status}.`);
  }

  // A 200 may hold the page of a login, the one of a user, the one of another version a CDN still has
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  if (!btoa(String.fromCharCode(...new Uint8Array(digest))).startsWith(hash)) {
    throw new Error(`Cannot store ${url}: the server answers with something else than the file of the build.`);
  }

  const headers = new Headers(response.headers);
  // A cache refuses an answer with `Vary: *`; the worker ignores the header anyway
  const refused = headers.get('vary')?.includes('*');
  if (refused) {
    headers.delete('vary');
  }

  // A page cannot be answered with a response that followed a redirect (/offline.html to /offline)
  return refused || response.redirected ? new Response(response.body, { headers }) : response;
}
