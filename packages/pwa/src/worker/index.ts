import type { PageVersion } from '../types/page-version.type';
import type { WorkerConfig } from '../types/worker-config.type';
import type { WorkerClient, WorkerFetchEvent, WorkerScope } from '../types/worker-scope.type';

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
 * The entry of a cache listing the pages opened with the version before, by the id of their client: the browser stops the worker, and
 * starts it again, while they are open.
 */
const OLDER_PAGES = 'pwa-older-pages';

/**
 * How the files are looked up: a server answering with `Vary` tells how it negotiates, not another content.
 */
const MATCH: CacheQueryOptions = { ignoreVary: true };

/**
 * The URL of a page of the build: the `index.html` of a folder, or a page of its own.
 */
const PAGE = /(?:\/|\.html)$/i;

/**
 * The headers of a page the script of its workers (`new Worker()`) comes with too: a browser blocks one without the
 * `Cross-Origin-Embedder-Policy` of the page, and runs it under its own `Content-Security-Policy`.
 */
const POLICIES = ['content-security-policy', 'cross-origin-embedder-policy'];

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
   * Its entry {@link LIST}, read only by who needs it: long in a large application, and a request needs the cache alone.
   */
  readonly list: Response;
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
 * @param cut - {@link slice}, which answers with a part of a file, given by a build storing what browsers ask for in parts.
 */
export function runServiceWorker(scope: WorkerScope, { version, files: hashes, lazy, assets, pages, offline, serverPaths, excludedPages }: WorkerConfig, cut?: typeof slice): void {
  const { caches } = scope;
  const base = readBase(scope);
  const prefix = cachePrefix(base);
  const name = `${prefix}${version}`;
  const listUrl = new URL(LIST, base).href;
  const olderPagesUrl = new URL(OLDER_PAGES, base).href;
  const files = new Map(Object.entries({ ...hashes, ...lazy }).map(([url, hash]) => [new URL(url, base).href, hash]));
  const lazyFiles = new Set(Object.keys(lazy).map(url => new URL(url, base).href));
  const folders = assets.map(folder => new URL(folder, base).href);
  const offlineUrl = offline && new URL(offline, base).href;
  const excluded = new Set(excludedPages.map(url => new URL(url, base).href));
  const patterns = serverPaths.map(pattern => new RegExp(pattern));
  let olderPages: Promise<Set<string>> | undefined;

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
        return { key, cache, list };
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
   * Finds what answers the navigation to a URL.
   *
   * @param url - The URL, without its query.
   * @returns The page of the application, and whether the server is asked first; `undefined` when only the server answers.
   */
  const findAnswer = (url: string): { readonly file: string, readonly asksServer: boolean } | undefined => {
    const path = url.slice(base.length).replace(/\/$/, '');
    if (pages === 'network' || !url.startsWith(base) || patterns.some(pattern => pattern.test(path))) {
      return undefined;
    }

    const file = findPage(url);
    // A lazy page comes from the server, already of the version it has: answered from here, it would count as older (see `findOlderPages`).
    // A path like the one of a file (`report.pdf`) may be one the build does not know
    return excluded.has(file) ? undefined : { file, asksServer: !files.has(file) || lazyFiles.has(file) || (file !== url && /\.[^/]*$/.test(path)) };
  };

  /**
   * Reads the pages opened with the version before the one of a cache.
   *
   * @param cache - The cache.
   * @returns The ids of their clients.
   */
  const readOlderPages = async (cache: Cache): Promise<Set<string>> => new Set<string>(await (await cache.match(olderPagesUrl))?.json());

  /**
   * Finds the pages opened with the version before, once this one took them over: the ones its worker answered. A page of the server
   * may be of this version already, and tells by its scripts (see `compare`).
   *
   * @returns The ids of their clients.
   */
  const findOlderPages = async (): Promise<Set<string>> => {
    const previous = await findPrevious();
    // Of a version before that one, maybe this very one when a release goes back to it
    const others = previous && await readOlderPages(previous.cache);
    const isOlder = ({ id, type, url }: WorkerClient): boolean => !others?.has(id)
      && (type === 'window' ? findAnswer(toBuildUrl(new URL(url)))?.asksServer === false : pages === 'shell');
    // Only the clients with a worker: one loaded without it, past the caches, is of the version of the server
    return new Set((await scope.clients.matchAll({ type: 'all' })).filter(isOlder).map(({ id }) => id));
  };

  /**
   * Gives the pages opened with the version before this one: found by the first event after this one took them over, then read by a
   * worker started again. N.B. The first may be a request or a message: Chromium sends `activate` a second later.
   *
   * @returns The ids of their clients.
   */
  const getOlderPages = (): Promise<Set<string>> =>
    olderPages ??= scope.registration.active?.state === 'activated' ? caches.open(name).then(readOlderPages) : findOlderPages();

  /**
   * Stores the pages opened with the version before.
   *
   * @param ids - The ids of their clients.
   */
  const saveOlderPages = async (ids: ReadonlySet<string>): Promise<void> =>
    (await caches.open(name)).put(olderPagesUrl, new Response(JSON.stringify(Array.from(ids))));

  /**
   * Finds the page an application with none at its root opens at, when the server, which would tell, cannot be reached: the one of
   * a language of the user, else the first. Never a lazy one, which may not be stored.
   *
   * @returns The URL of the page, `undefined` when they all are lazy.
   */
  const findHome = (): string | undefined => {
    const folders = Array.from(files.keys()).filter(url => url.endsWith('/') && !lazyFiles.has(url));
    const languages = scope.navigator.languages.flatMap(language => [language, language.split('-')[0]]).map(language => new URL(`${language}/`, base).href);
    return languages.find(url => folders.includes(url)) ?? folders[0];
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
   * Finds a file this version does not store, for a page not known to be older: the one the server has now, since it may write again
   * what `exclude` leaves out, else the one of the version before, whose page may not be known yet.
   *
   * @param request - The request for it.
   * @param url - Its URL.
   * @returns The file, or what the server answers when the version before has none either.
   */
  const findUnstored = async (request: Request, url: string): Promise<Response> => {
    const answer = await scope.fetch(request).catch(() => undefined);
    // Many servers answer with the page of the application for a file they do not have
    if (answer?.ok && !answer.headers.get('content-type')?.startsWith('text/html')) {
      return answer;
    }

    return await (await findPrevious())?.cache.match(url, MATCH) ?? answer ?? Response.error();
  };

  /**
   * Stores the files of this version: the ones the version before it has are copied, the others downloaded. The pages always are, since
   * the headers they come with may change when their content does not, and every file is when the ones of {@link POLICIES} did.
   */
  const install = async (): Promise<void> => {
    // What an installation interrupted left, or this very version before the one a release took back
    await caches.delete(name);
    const previous = await findPrevious();
    const known: Partial<Record<string, string>> = await previous?.list.json() ?? {};
    const cache = await caches.open(name);
    /**
     * Stores some files. One stored once it is used is so again only if the version before holds it, and its failure costs only the file.
     *
     * @param isChosen - Tells, by its URL, whether a file is one of them.
     * @param mode - `no-cache`, to copy what did not change and download the content of now of the others, or `reload` for the headers of
     *   now too: a browser keeps some of the ones it has when the server answers 304, and some servers send few of them with it.
     * @returns Whether the {@link POLICIES} of one of them changed.
     */
    const store = async (isChosen: (url: string) => boolean, mode: 'no-cache' | 'reload'): Promise<boolean> => {
      const changes = await Promise.all(Array.from(files).filter(([url]) => isChosen(url)).map(async ([url, hash]) => {
        const isLazy = lazyFiles.has(url);
        const before = await previous?.cache.match(url, MATCH);
        if (isLazy && !before) {
          return false;
        }

        try {
          // Any code of the origin writes in a cache: what an XSS changed there is not carried from a version to the next
          const isSame = before && mode === 'no-cache' && known[url] === hash && await hasHash(before, hash);
          const file = isSame ? before : await check(await scope.fetch(url, { cache: mode }), url, hash);
          await cache.put(url, file);
          return !!before && POLICIES.some(policy => before.headers.get(policy) !== file.headers.get(policy));
        } catch (error) {
          if (isLazy) {
            return false;
          }

          throw error;
        }
      }));
      return changes.includes(true);
    };

    try {
      const mode = await store(url => PAGE.test(url), 'reload') ? 'reload' : 'no-cache';
      await store(url => !PAGE.test(url) && !lazyFiles.has(url), mode);
      // Response.json() is missing in Safari 16
      await cache.put(listUrl, new Response(JSON.stringify(Object.fromEntries(files))));
      // Last, since they may fill the disk: what the version cannot do without is stored
      await store(url => !PAGE.test(url) && lazyFiles.has(url), mode);
    } catch (error) {
      await caches.delete(name);
      throw error;
    }

    await scope.skipWaiting();
  };

  /**
   * Stores what the server answered with, when it is one of the files stored once they are used.
   *
   * @param event - The event of the request.
   * @param url - The URL of the file.
   * @param response - The answer.
   * @returns The answer, at once and whatever it is: only the file of the build is stored.
   */
  const keep = (event: WorkerFetchEvent, url: string, response: Response): Response => {
    if (lazyFiles.has(url)) {
      // Another content, a 404 or a full disk: the file goes on needing the network
      event.waitUntil(check(response.clone(), url, files.get(url)!).then(async file => (await caches.open(name)).put(url, file)).catch(() => undefined));
    }

    return response;
  };

  /**
   * Removes the versions before the previous one, and the ones never stored whole, then takes over the pages.
   */
  const activate = async (): Promise<void> => {
    // Before taking over the pages loaded without a worker, which are none of them
    const older = await getOlderPages();
    const previous = await findPrevious();
    await Promise.all((await listEarlier()).filter(key => key !== previous?.key).map(key => caches.delete(key)));
    const { navigationPreload } = scope.registration;
    // The page is asked for while the worker starts, when it only passes it on
    await (offlineUrl ? navigationPreload?.enable() : navigationPreload?.disable());
    await scope.clients.claim();
    await saveOlderPages(older);
  };

  /**
   * Compares the version of a page with this one. A page of the server found older gets the files of its version from now on.
   *
   * @param id - The id of the client of the page.
   * @param scripts - The URLs of the modules of the page.
   * @returns Which one the page is of.
   */
  const compare = async (id: string, scripts: readonly string[]): Promise<PageVersion> => {
    const older = await getOlderPages();
    if (older.has(id)) {
      return 'older';
    }

    const urls = scripts.map(url => toBuildUrl(new URL(url)));
    if (urls.every(url => files.has(url))) {
      return 'same';
    }

    const previous: object | undefined = await (await findPrevious())?.list.json();
    if (!previous || !urls.every(url => url in previous)) {
      return 'unknown';
    }

    older.add(id);
    await saveOlderPages(older);
    return 'older';
  };

  scope.addEventListener('install', event => event.waitUntil(install()));
  scope.addEventListener('activate', event => event.waitUntil(activate()));
  scope.addEventListener('message', event => {
    const { data, ports, source } = event;
    if (data?.type === 'pwa:version') {
      event.waitUntil(compare(source.id, data.scripts).then(answer => ports[0].postMessage(answer)));
    }
  });
  scope.addEventListener('fetch', event => {
    const { clientId, request } = event;
    if (request.method !== 'GET') {
      return;
    }

    const address = new URL(request.url);
    const { search } = address;
    const url = toBuildUrl(address);
    if (request.mode === 'navigate') {
      if (pages === 'network') {
        // A document opened by a link (a PDF) is a file of the build too
        const file = files.has(url) ? url : offlineUrl;
        if (file) {
          event.respondWith((async () => {
            try {
              const preloaded = await event.preloadResponse;
              // Firefox gives an error response where the other browsers reject
              return keep(event, url, preloaded && preloaded.type !== 'error' ? preloaded : await scope.fetch(request));
            } catch (error) {
              return await read(file) ?? (offlineUrl ? await read(offlineUrl) : undefined) ?? Promise.reject(error);
            }
          })());
        }

        return;
      }

      const answer = findAnswer(url);
      if (!answer) {
        return;
      }

      const { file, asksServer } = answer;
      event.respondWith((async () => {
        if (asksServer) {
          try {
            return keep(event, file, await scope.fetch(request));
          } catch {
            // Without the network it is a page of the application
            if (!files.has(file)) {
              const home = findHome();
              return home ? Response.redirect(home) : Response.error();
            }
          }
        }

        const page = await read(file);
        // As a server does: the relative URLs of the page start from its folder
        return page && file === `${url}/` ? Response.redirect(`${file}${search}`) : page ?? scope.fetch(request);
      })());
      return;
    }

    const isStored = files.has(url);
    const isLazy = lazyFiles.has(url);
    const range = request.headers.get('range');
    // A part of a file (a video) is no answer to store, and only a file stored in advance can be cut
    if (search || (range && !(cut && isStored && !isLazy))) {
      return;
    }

    if (isStored || isBuilt(url, request.destination)) {
      event.respondWith((async () => {
        // The files of the public folder keep their names from a version to the next
        const previous = (await getOlderPages()).has(clientId) ? await findPrevious() : undefined;
        const file = await previous?.cache.match(url, MATCH) ?? (isStored ? await read(url) : undefined);
        if (file) {
          return range && cut ? cut(file, range) : file;
        }

        if (!isStored) {
          return findUnstored(request, url);
        }

        // The cache of the browser may hold the file of the version before, which would never be stored
        return isLazy ? keep(event, url, await scope.fetch(request, { cache: 'no-cache' })) : scope.fetch(request);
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
 * Cuts the part of a file a request asks for, as a server does: `<audio>` and `<video>` ask for parts, and Safari plays nothing else.
 *
 * @param file - The file.
 * @param range - The `Range` of the request.
 * @returns The part; the whole file, as a server may answer too, for a range which is not one from a byte on, or starts past the end.
 */
export async function slice(file: Response, range: string): Promise<Response> {
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(range) ?? [];
  if (!from) {
    return file;
  }

  const content = await file.blob();
  const { size, type } = content;
  const start = Number(from);
  const end = Math.min(to ? Number(to) + 1 : size, size);
  // The headers of the file are not copied: a `Content-Encoding` tells of a body already decoded. The blob gives its type
  return start < end
    ? new Response(content.slice(start, end, type), { status: 206, headers: { 'content-range': `bytes ${start}-${end - 1}/${size}`, 'content-length': `${end - start}` } })
    : new Response(content);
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
 * Tells whether an answer holds a file of the build.
 *
 * @param response - The answer, whose body can still be read after.
 * @param hash - The hash of the content of the file in the build.
 * @returns Whether its content has that hash.
 */
async function hasHash(response: Response, hash: string): Promise<boolean> {
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  return btoa(String.fromCharCode(...new Uint8Array(digest))).startsWith(hash);
}

/**
 * Checks what the server answered with for a file of the build.
 *
 * @param response - The answer.
 * @param url - The URL of the file.
 * @param hash - The hash of its content in the build.
 * @returns The answer, to be stored.
 * @throws When it is not that very file: a version is then not installed, the browser tries again later, and the one before it goes on.
 */
async function check(response: Response, url: string, hash: string): Promise<Response> {
  if (!response.ok) {
    throw new Error(`Cannot store ${url}: the server answered ${response.status}.`);
  }

  // A 200 may hold the page of a login, the one of a user, the one of another version a CDN still has
  if (!await hasHash(response, hash)) {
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
