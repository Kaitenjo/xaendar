import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkerConfig } from '../types/worker-config.type';
import type { WorkerClient, WorkerScope } from '../types/worker-scope.type';
import { hash } from '../utils/build-files/build-files.utils';
import { patternToRegExp } from '../utils/path-pattern/path-pattern.utils';
import { removeServiceWorker, runServiceWorker, slice } from './index';

const ORIGIN = 'https://site.test';

/** The caches of an origin, whose entries are read again and again as the ones of a browser. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, Response>>();

  async keys(): Promise<string[]> {
    return Array.from(this.stores.keys());
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }

  async open(name: string): Promise<{ match: (url: string) => Promise<Response | undefined>, put: (url: string, response: Response) => Promise<void> }> {
    let store = this.stores.get(name);
    if (!store) {
      this.stores.set(name, store = new Map());
    }

    return {
      match: async url => store.get(url)?.clone(),
      put: async (url, response) => {
        if (response.headers.get('vary')?.includes('*')) {
          throw new TypeError('Vary header contains *');
        }

        store.set(url, response);
      }
    };
  }
}

/** A worker started with a config, whose events the test sends. */
type Started = {
  scope: WorkerScope;
  send: (type: 'install' | 'activate') => Promise<unknown>;
  ask: (url: string, init?: { method?: string, mode?: string, destination?: string, headers?: Record<string, string>, preload?: Response, client?: string }) => Promise<Response> | undefined;
  message: (data: unknown, client?: string) => Promise<unknown[]>;
};

/** The config of a worker, its files told by their URLs alone: the hashes are the ones of the build. */
type Options = Partial<Omit<WorkerConfig, 'files' | 'lazy'>> & { files?: string[], lazy?: string[] };

let caches: FakeCaches;
/** The files of the build, by path. */
let built: Record<string, string>;
/** What the server answers, by path: nothing is a network failure. */
let server: Record<string, () => Response>;
let fetched: string[];
/** How each request to the server uses the cache of the browser. */
let cacheModes: (RequestCache | undefined)[];
let preload: string[];
let languages: string[];
/** What the worker goes on doing once it answered. */
let pending: Promise<unknown>[];
/** The pages open with a worker, and the workers they started. */
let clients: WorkerClient[];

const text = (body: string, type = 'text/javascript', status = 200) => () => new Response(body, { status, headers: { 'content-type': type } });

/** Adds a file to the build, which the server has. */
function publish(path: string, body: string, type?: string): void {
  built[path] = body;
  server[path] = text(body, type);
}

function start(run: (scope: WorkerScope) => void, folder = '/', hasPreload = true): Started {
  const listeners = new Map<string, (event: never) => void>();
  // Of a worker the browser starts again
  const active = { state: 'activated' };
  const scope = {
    location: { href: `${ORIGIN}${folder}service-worker.js` },
    navigator: { languages },
    caches: caches as unknown as CacheStorage,
    registration: {
      active,
      navigationPreload: hasPreload ? { enable: async () => void preload.push('enable'), disable: async () => void preload.push('disable') } : undefined,
      unregister: vi.fn(async () => true)
    },
    clients: { claim: vi.fn(async () => undefined), matchAll: async () => clients },
    skipWaiting: vi.fn(async () => undefined),
    fetch: async (request: Request | string, options?: RequestInit) => {
      cacheModes.push(options?.cache);
      const { pathname } = new URL(typeof request === 'string' ? request : request.url);
      fetched.push(pathname);
      const answer = server[pathname];
      if (!answer) {
        throw new TypeError('Failed to fetch');
      }

      return answer();
    },
    addEventListener: (type: string, listener: (event: never) => void) => void listeners.set(type, listener)
  } as unknown as WorkerScope;
  run(scope);
  return {
    scope,
    async send(type) {
      let done: Promise<unknown> | undefined;
      // It takes over the pages once installed, before the browser sends `activate`
      active.state = 'activating';
      listeners.get(type)!({ waitUntil: (promise: Promise<unknown>) => done = promise } as never);
      await done;
      active.state = type === 'activate' ? 'activated' : 'activating';
    },
    ask(url, { method = 'GET', mode = 'cors', destination = '', headers = {}, preload: preloaded, client = 'new' } = {}) {
      let answer: Promise<Response> | undefined;
      listeners.get('fetch')!({
        request: { url: `${ORIGIN}${url}`, method, mode, destination, headers: new Headers(headers) },
        clientId: client,
        preloadResponse: preloaded && Promise.resolve(preloaded),
        respondWith: (response: Promise<Response>) => answer = response,
        waitUntil: (promise: Promise<unknown>) => pending.push(promise)
      } as never);
      return answer;
    },
    async message(data, client = 'new') {
      const replies = new Array<unknown>();
      let done: Promise<unknown> | undefined;
      listeners.get('message')!({
        data,
        source: { id: client },
        ports: [{ postMessage: (reply: unknown) => replies.push(reply) }],
        waitUntil: (promise: Promise<unknown>) => done = promise
      } as never);
      await done;
      return replies;
    }
  };
}

/** The files of the build by their hashes, as the plugin writes them. */
const hashes = (urls: string[], folder: string) => Object.fromEntries(urls.map(url => [url, hash(built[new URL(url, `${ORIGIN}${folder}`).pathname])]));

const config = (version: string, { files = ['./', 'assets/main.js', 'logo.svg'], lazy = [], ...options }: Options = {}, folder = '/'): WorkerConfig => ({
  version, files: hashes(files, folder), lazy: hashes(lazy, folder), assets: ['assets/'], pages: 'shell', serverPaths: [], excludedPages: [], ...options
});

/** Installs and activates a version, with the files of the build. */
async function release(version: string, options?: Options, folder?: string, cut?: typeof slice): Promise<Started> {
  const worker = start(scope => runServiceWorker(scope, config(version, options, folder), cut), folder);
  await worker.send('install');
  await worker.send('activate');
  return worker;
}

const read = async (answer: Promise<Response> | undefined) => (await answer)?.text();

beforeEach(() => {
  caches = new FakeCaches();
  fetched = [];
  cacheModes = [];
  preload = [];
  languages = ['fr', 'it-IT'];
  pending = [];
  clients = [];
  built = {};
  server = {};
  publish('/', 'page', 'text/html');
  publish('/assets/main.js', 'main');
  publish('/logo.svg', 'logo', 'image/svg+xml');
  publish('/offline.html', 'offline', 'text/html');
});

describe('runServiceWorker', () => {
  it('stores the files of the version, then takes over at once', async () => {
    const { scope } = await release('1');
    expect(fetched.sort()).toEqual(['/', '/assets/main.js', '/logo.svg']);
    expect(await caches.keys()).toEqual(['pwa|/|1']);
    expect(scope.skipWaiting).toHaveBeenCalledOnce();
    expect(scope.clients.claim).toHaveBeenCalledOnce();
  });

  it('opens every page and file of the application without the network', async () => {
    const worker = await release('1');
    server = {};
    expect(await read(worker.ask('/', { mode: 'navigate' }))).toBe('page');
    expect(await read(worker.ask('/orders/3?tab=1', { mode: 'navigate' }))).toBe('page');
    expect(await read(worker.ask('/logo.svg', { mode: 'navigate' }))).toBe('logo');
    expect(await read(worker.ask('/assets/main.js'))).toBe('main');
  });

  it('finds a file whose name the browser encodes less than the build', async () => {
    const files = ['photo%5B1%5D.png', 'a%7Cb%5Ec.png', 'notes%5B1%5D.html'];
    files.forEach(url => publish(`/app%5B2%5D/${url}`, url));
    const built = config('1', { files, serverPaths: [patternToRegExp('files[1]/*')] }, '/app%5B2%5D/');
    const worker = start(scope => runServiceWorker(scope, built), '/app[2]/');
    await worker.send('install');
    server = {};
    for (const url of ['/app[2]/photo[1].png', '/app[2]/photo%5B1%5D.png', '/app%5B2%5D/photo[1].png']) {
      expect(await read(worker.ask(url))).toBe('photo%5B1%5D.png');
    }

    expect(await read(worker.ask('/app[2]/a|b%5Ec.png'))).toBe('a%7Cb%5Ec.png');
    expect(await read(worker.ask('/app[2]/a|b^c.png'))).toBe('a%7Cb%5Ec.png');
    expect(await read(worker.ask('/app[2]/notes[1]', { mode: 'navigate' }))).toBe('notes%5B1%5D.html');
    expect(await worker.message({ type: 'pwa:version', scripts: [`${ORIGIN}/app%5B2%5D/photo[1].png`] })).toEqual(['same']);
    expect(worker.ask('/app[2]/files[1]/a', { mode: 'navigate' })).toBeUndefined();
    await start(removeServiceWorker, '/app[2]/').send('activate');
    expect(await caches.keys()).toEqual([]);
  });

  it('opens the page of the closest folder, as the one of a language', async () => {
    publish('/it/', 'pagina', 'text/html');
    const worker = await release('1', { files: ['./', 'it/'] });
    expect(await read(worker.ask('/it/ordini/3', { mode: 'navigate' }))).toBe('pagina');
    expect(await read(worker.ask('/item', { mode: 'navigate' }))).toBe('page');
  });

  it('leads to the folder of a page asked for without its last slash, from which its relative URLs start', async () => {
    publish('/contact/', 'contact', 'text/html');
    publish('/v1.2/', 'notes', 'text/html');
    const worker = await release('1', { files: ['./', 'contact/', 'v1.2/'] });
    const location = async (url: string) => (await worker.ask(url, { mode: 'navigate' }))!.headers.get('location');
    expect(await location('/contact')).toBe(`${ORIGIN}/contact/`);
    expect(await location('/contact?from=home')).toBe(`${ORIGIN}/contact/?from=home`);
    server = {};
    expect(await location('/v1.2')).toBe(`${ORIGIN}/v1.2/`);
    expect(await read(worker.ask('/contact/', { mode: 'navigate' }))).toBe('contact');
    // The browser removed the page: the server tells where it is
    caches.stores.get('pwa|/|1')!.clear();
    server['/contact'] = text('the server', 'text/html');
    expect(await read(worker.ask('/contact', { mode: 'navigate' }))).toBe('the server');
  });

  it('opens a page of its own without the .html of its file, as servers do', async () => {
    publish('/about.html', 'about', 'text/html');
    const worker = await release('1', { files: ['./', 'about.html'] });
    for (const url of ['/about.html', '/about', '/about/', '/about?from=home']) {
      expect(await read(worker.ask(url, { mode: 'navigate' }))).toBe('about');
    }

    expect(await read(worker.ask('/about/us', { mode: 'navigate' }))).toBe('page');
  });

  it('leaves the pages which are not stored to the server, with the paths below them', async () => {
    publish('/admin/help/', 'help', 'text/html');
    const worker = await release('1', { files: ['./', 'admin/help/'], excludedPages: ['admin/', 'about.html'] });
    for (const url of ['/admin', '/admin/', '/admin/users/3', '/about', '/about.html']) {
      expect(worker.ask(url, { mode: 'navigate' })).toBeUndefined();
    }

    expect(await read(worker.ask('/admin/help/faq', { mode: 'navigate' }))).toBe('help');
    expect(await read(worker.ask('/orders', { mode: 'navigate' }))).toBe('page');
  });

  it('opens the page of the language of the user when the root has none and the server cannot be reached', async () => {
    publish('/it/', 'pagina', 'text/html');
    publish('/en/', 'page', 'text/html');
    server['/'] = text('chosen by the server', 'text/html');
    const worker = await release('1', { files: ['en/', 'it/'] });
    expect(await read(worker.ask('/', { mode: 'navigate' }))).toBe('chosen by the server');
    server = {};
    expect((await worker.ask('/', { mode: 'navigate' }))!.headers.get('location')).toBe(`${ORIGIN}/it/`);
    languages.length = 0;
    expect((await worker.ask('/', { mode: 'navigate' }))!.headers.get('location')).toBe(`${ORIGIN}/en/`);
  });

  it('leaves the other requests to the browser', async () => {
    const worker = await release('1', { serverPaths: ['^logout$', '^auth(?:/.*)?$'] });
    expect(worker.ask('/api/orders')).toBeUndefined();
    expect(worker.ask('/', { method: 'POST', mode: 'navigate' })).toBeUndefined();
    expect(worker.ask('/logo.svg?v=2')).toBeUndefined();
    expect(worker.ask('/logo.svg', { headers: { range: 'bytes=0-1' } })).toBeUndefined();
    expect(worker.ask('/logout/', { mode: 'navigate' })).toBeUndefined();
    expect(worker.ask('/auth/callback?code=1', { mode: 'navigate' })).toBeUndefined();
  });

  it('asks the server for a page named like a file, which is one of the application without the network', async () => {
    const worker = await release('1');
    server['/report.pdf'] = text('pdf', 'application/pdf');
    expect(await read(worker.ask('/report.pdf', { mode: 'navigate' }))).toBe('pdf');
    server = {};
    expect(await read(worker.ask('/users/ada.l', { mode: 'navigate' }))).toBe('page');
  });

  it('asks the server for what the browser removed', async () => {
    const worker = await release('1');
    caches.stores.clear();
    expect(await read(worker.ask('/', { mode: 'navigate' }))).toBe('page');
    expect(await read(worker.ask('/assets/main.js'))).toBe('main');
    expect((await worker.ask('/assets/other.js'))!.type).toBe('error');
  });

  it('downloads only what changed, and keeps the files of the previous version alone', async () => {
    publish('/assets/old.js', 'old');
    await release('1', { files: ['./', 'assets/old.js', 'logo.svg'] });
    fetched = [];
    publish('/', 'page2', 'text/html');
    const second = await release('2');
    expect(fetched.sort()).toEqual(['/', '/assets/main.js']);
    delete server['/assets/old.js'];
    expect(await read(second.ask('/assets/old.js'))).toBe('old');
    await release('3');
    expect(await caches.keys()).toEqual(['pwa|/|2', 'pwa|/|3']);
  });

  it('keeps the files of the previous version beside the pages, leaving the requests of the application to the browser', async () => {
    publish('/app/', 'page', 'text/html');
    publish('/app/lazy-1.js', 'lazy');
    await release('1', { files: ['./', 'lazy-1.js'], assets: ['', 'js/'] }, '/app/');
    delete server['/app/lazy-1.js'];
    const worker = await release('2', { files: ['./'], assets: ['', 'js/'] }, '/app/');
    expect(await read(worker.ask('/app/lazy-1.js', { destination: 'script' }))).toBe('lazy');
    expect(worker.ask('/app/orders')).toBeUndefined();
    expect(worker.ask('/app/photos/3.png', { destination: 'image' })).toBeUndefined();
    expect(worker.ask('/other.js', { destination: 'script' })).toBeUndefined();
    server['/app/js/3.json'] = text('data');
    expect(await read(worker.ask('/app/js/3.json'))).toBe('data');
  });

  it('keeps the modules of the previous version in a folder this one does not have', async () => {
    for (const path of ['/orders/list-1.js', '/orders/list-1.css', '/orders/list-1.png']) {
      publish(path, 'old');
    }

    await release('1', { files: ['./', 'orders/list-1.js', 'orders/list-1.css', 'orders/list-1.png'], assets: ['orders/'] });
    const worker = await release('2', { files: ['./'], assets: [] });
    server = {};
    expect(await read(worker.ask('/orders/list-1.js', { destination: 'script' }))).toBe('old');
    expect(await read(worker.ask('/orders/list-1.css', { destination: 'style' }))).toBe('old');
    expect(worker.ask('/orders/list-1.png', { destination: 'image' })).toBeUndefined();
    expect(worker.ask('/orders/3')).toBeUndefined();
  });

  it('asks the server for a file this version leaves out, which it may have written again', async () => {
    publish('/config.js', 'one');
    await release('1', { files: ['./', 'config.js'] });
    const worker = await release('2', { files: ['./'], assets: ['', 'assets/'] });
    const ask = () => read(worker.ask('/config.js', { destination: 'script' }));
    publish('/config.js', 'two');
    expect(await ask()).toBe('two');
    publish('/config.js', 'three');
    expect(await ask()).toBe('three');
  });

  it.each([
    ['cannot be reached', undefined],
    ['has it no more', text('Not found', 'text/plain', 404)],
    ['answers with the page of the application', text('page', 'text/html; charset=utf-8')]
  ])('gives a module of the previous version to a page not known to be of it when the server %s', async (_case, answer) => {
    publish('/assets/lazy-1.js', 'lazy');
    await release('1', { files: ['./', 'assets/lazy-1.js'] });
    const worker = await release('2');
    server = answer ? { '/assets/lazy-1.js': answer, '/assets/none.js': answer } : {};
    expect(await read(worker.ask('/assets/lazy-1.js', { destination: 'script' }))).toBe('lazy');
    expect((await worker.ask('/assets/none.js', { destination: 'script' }))!.status).toBe(answer?.().status ?? 0);
  });

  it('downloads each page again, whole, for the headers the server sends now', async () => {
    publish('/about.html', 'about', 'text/html');
    publish('/HELP.HTML', 'help', 'text/html');
    const files = ['./', 'HELP.HTML', 'about.html', 'logo.svg'];
    await release('1', { files });
    fetched = [];
    cacheModes = [];
    server['/'] = () => new Response('page', { headers: { 'x-frame-options': 'DENY' } });
    const worker = await release('2', { files });
    expect([fetched.sort(), cacheModes]).toEqual([['/', '/HELP.HTML', '/about.html'], ['reload', 'reload', 'reload']]);
    expect((await worker.ask('/', { mode: 'navigate' }))?.headers.get('x-frame-options')).toBe('DENY');
    publish('/logo.svg', 'logo2', 'image/svg+xml');
    cacheModes = [];
    await release('3', { files: ['logo.svg'] });
    expect(cacheModes).toEqual(['no-cache']);
  });

  it('downloads every file again, whole, when the policies of a page changed: the script of a worker needs them too', async () => {
    const policy = { 'content-security-policy': 'script-src \'self\'' };
    server['/'] = () => new Response('page', { headers: policy });
    await release('1');
    fetched = [];
    await release('2');
    expect(fetched).toEqual(['/']);
    server['/'] = () => new Response('page', { headers: { ...policy, 'cross-origin-embedder-policy': 'require-corp' } });
    fetched = [];
    cacheModes = [];
    await release('3');
    expect([fetched, cacheModes]).toEqual([['/', '/assets/main.js', '/logo.svg'], ['reload', 'reload', 'reload']]);
  });

  it('downloads a file unchanged which the browser removed', async () => {
    await release('1');
    caches.stores.get('pwa|/|1')!.delete(`${ORIGIN}/logo.svg`);
    fetched = [];
    await release('2');
    expect(fetched).toContain('/logo.svg');
  });

  it('downloads a file unchanged whose copy the code of a page changed', async () => {
    await release('1');
    await (await caches.open('pwa|/|1')).put(`${ORIGIN}/logo.svg`, new Response('stolen'));
    fetched = [];
    const worker = await release('2');
    expect(fetched).toContain('/logo.svg');
    expect(await read(worker.ask('/logo.svg'))).toBe('logo');
  });

  it('is installed by a browser without Response.json, as Safari 16', async () => {
    const json = vi.spyOn(Response, 'json').mockImplementation(() => {
      throw new TypeError('Response.json is not a function');
    });
    await release('1').finally(() => json.mockRestore());
    fetched = [];
    await release('2');
    expect(fetched).toEqual(['/']);
  });

  it('starts again after an installation interrupted', async () => {
    await (await caches.open('pwa|/|1')).put(`${ORIGIN}/other.js`, new Response('partial'));
    await release('1');
    expect(caches.stores.get('pwa|/|1')!.has(`${ORIGIN}/other.js`)).toBe(false);
  });

  it('goes on from the last version stored whole after an installation interrupted', async () => {
    publish('/assets/old.js', 'old');
    const first = await release('1', { files: ['./', 'assets/old.js', 'logo.svg'] });
    // The browser was closed meanwhile
    await (await caches.open('pwa|/|2')).put(`${ORIGIN}/logo.svg`, new Response('partial'));
    expect(await read(first.ask('/assets/main.js'))).toBe('main');
    fetched = [];
    const third = await release('3');
    expect(fetched).toEqual(['/', '/assets/main.js']);
    expect(await caches.keys()).toEqual(['pwa|/|1', 'pwa|/|3']);
    delete server['/assets/old.js'];
    expect(await read(third.ask('/assets/old.js'))).toBe('old');
  });

  it('leaves the cache of a version being installed alone', async () => {
    const worker = start(scope => runServiceWorker(scope, config('1')));
    await worker.send('install');
    await caches.open('pwa|/|2');
    await worker.send('activate');
    expect(await caches.keys()).toEqual(['pwa|/|1', 'pwa|/|2']);
  });

  it('installs again a version a release goes back to, after the one it takes back', async () => {
    await release('1');
    publish('/assets/new.js', 'new');
    await release('2', { files: ['./', 'assets/new.js'] });
    const worker = await release('1');
    expect(await caches.keys()).toEqual(['pwa|/|2', 'pwa|/|1']);
    delete server['/assets/new.js'];
    expect(await read(worker.ask('/assets/new.js'))).toBe('new');
  });

  it('installs nothing when the server does not answer with the files of the build, and the version before goes on', async () => {
    server['/assets/main.js'] = text('gone', 'text/plain', 404);
    await expect(release('1')).rejects.toThrow('Cannot store https://site.test/assets/main.js: the server answered 404.');
    // The page a server answers any path with
    server['/assets/main.js'] = text('page', 'text/html');
    await expect(release('1')).rejects.toThrow('Cannot store https://site.test/assets/main.js: the server answers with something else than the file of the build.');
    server['/assets/main.js'] = () => new Response('main');
    const first = await release('1');
    publish('/', 'page2', 'text/html');
    server['/'] = text('login', 'text/html');
    await expect(release('2')).rejects.toThrow('Cannot store https://site.test/: the server answers with something else');
    expect(await caches.keys()).toEqual(['pwa|/|1']);
    expect(await read(first.ask('/', { mode: 'navigate' }))).toBe('page');
  });

  it('stores what a redirect leads to as the answer of the file', async () => {
    server['/logo.svg'] = () => Object.defineProperty(new Response('logo'), 'redirected', { value: true });
    const worker = await release('1');
    const answer = await worker.ask('/logo.svg');
    expect([answer!.redirected, await answer!.text()]).toEqual([false, 'logo']);
  });

  it('stores the files of a server answering with Vary: *, which a cache refuses', async () => {
    const headers = { 'content-type': 'text/javascript', vary: 'Accept-Encoding, *' };
    server['/assets/main.js'] = () => new Response('main', { headers });
    const worker = await release('1');
    const answer = await worker.ask('/assets/main.js');
    expect([Object.fromEntries(answer!.headers), await answer!.text()]).toEqual([{ 'content-type': 'text/javascript' }, 'main']);
  });

  it('has caches of its own for each application of the site', async () => {
    publish('/it/', 'pagina', 'text/html');
    const files = ['./'];
    await release('1');
    await release('1', { files }, '/it/');
    await release('2', { files }, '/it/');
    await release('3', { files }, '/it/');
    expect(await caches.keys()).toEqual(['pwa|/|1', 'pwa|/it/|2', 'pwa|/it/|3']);
  });

  it('answers the pages of the server, then the offline page without the network', async () => {
    const worker = await release('1', { pages: 'network', files: ['offline.html'], offline: 'offline.html', assets: [] });
    server['/orders'] = text('orders', 'text/html');
    expect(preload).toEqual(['enable']);
    expect(await read(worker.ask('/orders', { mode: 'navigate' }))).toBe('orders');
    expect(await read(worker.ask('/orders', { mode: 'navigate', preload: new Response('preloaded') }))).toBe('preloaded');
    expect(worker.ask('/assets/other.js')).toBeUndefined();
    server = {};
    expect(await read(worker.ask('/orders', { mode: 'navigate' }))).toBe('offline');
    // Firefox gives the failure of the request made in advance as a response
    expect(await read(worker.ask('/orders', { mode: 'navigate', preload: Response.error() }))).toBe('offline');
    caches.stores.clear();
    await expect(worker.ask('/orders', { mode: 'navigate' })).rejects.toThrow('Failed to fetch');
  });

  it('leaves the pages of the server alone with no offline page', async () => {
    const worker = await release('1', { pages: 'network' });
    expect(worker.ask('/orders', { mode: 'navigate' })).toBeUndefined();
    expect(preload).toEqual(['disable']);
  });

  it('opens a document of the build among the pages of the server without the network', async () => {
    publish('/terms.pdf', 'terms', 'application/pdf');
    for (const offline of ['offline.html', undefined]) {
      const worker = await release('1', { files: ['terms.pdf', 'offline.html'], pages: 'network', offline });
      const open = (url = '/terms.pdf') => worker.ask(url, { mode: 'navigate' });
      server['/terms.pdf'] = text('terms of now');
      expect(await read(open())).toBe('terms of now');
      const { '/terms.pdf': _, ...others } = server;
      server = others;
      expect(await read(open())).toBe('terms');
      // Removed by the browser
      caches.stores.get('pwa|/|1')!.delete(`${ORIGIN}/terms.pdf`);
      await (offline ? expect(read(open())).resolves.toBe('offline') : expect(open()).rejects.toThrow('Failed to fetch'));
      publish('/terms.pdf', 'terms', 'application/pdf');
      await caches.delete('pwa|/|1');
    }
  });

  it('answers with a part of a file stored when the build has files asked for in parts', async () => {
    publish('/song.mp3', '0123456789', 'audio/mpeg');
    const files = ['./', 'song.mp3'];
    const worker = await release('1', { files }, '/', slice);
    const ask = (range: string, url = '/song.mp3', client?: string) => worker.ask(url, { headers: { range }, client });
    const told = async (range: string) => {
      const answer = (await ask(range))!;
      return [answer.status, answer.headers.get('content-range'), answer.headers.get('content-type'), await answer.text()];
    };

    server['/song.mp3'] = text('part', 'audio/mpeg', 206);
    expect(await told('bytes=2-4')).toEqual([206, 'bytes 2-4/10', 'audio/mpeg', '234']);
    expect((await ask('bytes=2-4'))!.headers.get('content-length')).toBe('3');
    expect(await told('bytes=7-')).toEqual([206, 'bytes 7-9/10', 'audio/mpeg', '789']);
    expect(await told('bytes=7-99')).toEqual([206, 'bytes 7-9/10', 'audio/mpeg', '789']);
    for (const range of ['bytes=-3', 'bytes=0-1,4-5', 'bytes=10-', 'bytes=5-2']) {
      expect(await told(range)).toEqual([200, null, 'audio/mpeg', '0123456789']);
    }

    expect(ask('bytes=0-', '/other.mp3')).toBeUndefined();
    expect(ask('bytes=0-', '/assets/other.js')).toBeUndefined();
    caches.stores.get('pwa|/|1')!.delete(`${ORIGIN}/song.mp3`);
    expect(await told('bytes=0-3')).toEqual([206, null, 'audio/mpeg', 'part']);
  });

  it('takes over where the browser cannot ask for a page in advance', async () => {
    for (const offline of [undefined, 'logo.svg']) {
      const worker = start(scope => runServiceWorker(scope, config('1', { offline })), '/', false);
      await worker.send('activate');
      expect(worker.scope.clients.claim).toHaveBeenCalledOnce();
    }
  });

  it('tells a page which version it is of by its scripts', async () => {
    publish('/assets/old.js', 'old');
    const ask = (worker: Started, ...names: string[]) => worker.message({ type: 'pwa:version', scripts: names.map(script => `${ORIGIN}/assets/${script}.js`) });
    const first = await release('1', { files: ['./', 'assets/old.js'] });
    // Of a version the server released meanwhile
    expect(await ask(first, 'main')).toEqual(['unknown']);
    const second = await release('2');
    expect(await ask(second, 'main')).toEqual(['same']);
    expect(await ask(second, 'old', 'gone')).toEqual(['unknown']);
    expect(await ask(second, 'old')).toEqual(['older']);
    expect(await second.message({ type: 'mine' })).toEqual([]);
    expect(await second.message(undefined)).toEqual([]);
  });
});

describe('the files stored once they are used', () => {
  const lazy = ['images/a.png', 'images/b.png', 'help/one.html'];

  /** Asks for a file as a page does, waiting for what the worker stores. */
  const use = async (worker: Started, url: string, init?: Parameters<Started['ask']>[1]) => {
    const body = await read(worker.ask(url, init));
    await Promise.all(pending);
    return body;
  };

  /** The paths a version stored, but the entries of its own. */
  const stored = (version: string) => Array.from(caches.stores.get(`pwa|/|${version}`)!.keys()).map(url => url.slice(ORIGIN.length)).filter(path => !path.startsWith('/pwa-')).sort();

  beforeEach(() => {
    publish('/images/a.png', 'a', 'image/png');
    publish('/images/b.png', 'b', 'image/png');
    publish('/help/one.html', 'one', 'text/html');
    // As hosts serve a page
    server['/help/one'] = server['/help/one.html'];
  });

  it('are left out of the installation, then asked for once', async () => {
    const worker = await release('1', { lazy });
    expect(stored('1')).toEqual(['/', '/assets/main.js', '/logo.svg']);
    fetched = [];
    cacheModes = [];
    expect(await use(worker, '/images/a.png')).toBe('a');
    expect(await use(worker, '/images/a.png')).toBe('a');
    // The browser may have the one of the version before
    expect([fetched, cacheModes]).toEqual([['/images/a.png'], ['no-cache']]);
    server = {};
    expect(await use(worker, '/images/a.png')).toBe('a');
    await expect(worker.ask('/images/b.png')).rejects.toThrow('Failed to fetch');
  });

  it('are stored only as the build wrote them', async () => {
    const worker = await release('1', { lazy });
    server['/images/a.png'] = text('of a user', 'image/png');
    server['/images/b.png'] = text('none', 'text/plain', 404);
    expect(await use(worker, '/images/a.png')).toBe('of a user');
    expect(await use(worker, '/images/b.png')).toBe('none');
    expect(await use(worker, '/images/b.png?size=2')).toBeUndefined();
    expect(stored('1')).toEqual(['/', '/assets/main.js', '/logo.svg']);
  });

  it('are shown by a browser whose disk is full', async () => {
    const worker = await release('1', { lazy });
    const { open } = caches;
    caches.open = async name => ({ ...await open.call(caches, name), put: async () => Promise.reject(new DOMException('full', 'QuotaExceededError')) });
    expect(await use(worker, '/images/a.png')).toBe('a');
  });

  it('are left to the browser when asked for in parts', async () => {
    const worker = await release('1', { lazy }, '/', slice);
    await use(worker, '/images/a.png');
    expect(worker.ask('/images/a.png', { headers: { range: 'bytes=0-' } })).toBeUndefined();
  });

  it('are brought by a new version to its own content, when the one before holds them', async () => {
    const first = await release('1', { lazy });
    for (const url of ['/images/a.png', '/images/b.png']) {
      await use(first, url);
    }

    await use(first, '/help/one', { mode: 'navigate' });
    publish('/images/b.png', 'b of 2', 'image/png');
    publish('/images/c.png', 'c', 'image/png');
    fetched = [];
    await release('2', { lazy: [...lazy, 'images/c.png'] });
    expect(fetched.sort()).toEqual(['/', '/help/one.html', '/images/b.png']);
    expect(stored('2')).toEqual(['/', '/assets/main.js', '/help/one.html', '/images/a.png', '/images/b.png', '/logo.svg']);
    server = {};
    const second = start(scope => runServiceWorker(scope, config('2', { lazy })));
    expect(await use(second, '/images/b.png')).toBe('b of 2');
  });

  it('never stop the installation of a new version', async () => {
    const first = await release('1', { lazy });
    await use(first, '/images/a.png');
    await use(first, '/help/one', { mode: 'navigate' });
    publish('/images/a.png', 'a of 2', 'image/png');
    server['/images/a.png'] = text('of 1 still', 'image/png');
    server['/help/one.html'] = text('gone', 'text/html', 500);
    await release('2', { lazy });
    expect(stored('2')).toEqual(['/', '/assets/main.js', '/logo.svg']);
  });

  it('leave the disk to what a new version cannot do without', async () => {
    const first = await release('1', { lazy });
    await use(first, '/images/a.png');
    await use(first, '/images/b.png');
    publish('/assets/new.js', 'new');
    const { open } = caches;
    let room = 4;
    caches.open = async name => {
      const { match, put } = await open.call(caches, name);
      return { match, put: async (url, response) => room-- > 0 ? put(url, response) : Promise.reject(new DOMException('full', 'QuotaExceededError')) };
    };
    const second = start(scope => runServiceWorker(scope, config('2', { files: ['./', 'logo.svg', 'assets/new.js'], lazy: ['images/a.png', 'images/b.png'] })));
    await second.send('install');
    expect(stored('2')).toEqual(['/', '/assets/new.js', '/logo.svg']);
    expect(await use(second, '/images/a.png')).toBe('a');
  });

  it('go on being stored when a version stores them in advance, and the other way round', async () => {
    const files = ['./', 'assets/main.js', 'logo.svg'];
    await release('1', { files: [...files, 'images/a.png'] });
    fetched = [];
    await release('2', { files, lazy });
    expect(stored('2')).toContain('/images/a.png');
    await release('3', { files: [...files, 'images/a.png', 'images/b.png'] });
    expect(fetched.sort()).toEqual(['/', '/', '/images/b.png']);
  });

  it('are pages of the server while it answers', async () => {
    const worker = await release('1', { lazy });
    const open = () => use(worker, '/help/one', { mode: 'navigate' });
    expect(await open()).toBe('one');
    server['/help/one'] = text('one of now', 'text/html');
    expect(await open()).toBe('one of now');
    server = {};
    expect(await open()).toBe('one');
    caches.stores.get('pwa|/|1')!.delete(`${ORIGIN}/help/one.html`);
    await expect(open()).rejects.toThrow('Failed to fetch');
  });

  it('are not pages of the version before once a new one takes over, until their scripts tell', async () => {
    await release('1', { lazy });
    clients = [{ id: 'home', type: 'window', url: `${ORIGIN}/` }, { id: 'help', type: 'window', url: `${ORIGIN}/help/one` }];
    publish('/assets/next.js', 'next');
    const worker = await release('2', { files: ['./', 'assets/next.js'], lazy });
    const compare = async (client: string, script: string) => (await worker.message({ type: 'pwa:version', scripts: [`${ORIGIN}${script}`] }, client))[0];
    expect(await compare('home', '/assets/next.js')).toBe('older');
    expect(await compare('help', '/assets/next.js')).toBe('same');
    expect(await compare('help', '/assets/main.js')).toBe('older');
  });

  it('are never the page an application with none at its root opens at', async () => {
    publish('/it/', 'pagina', 'text/html');
    publish('/en/', 'page', 'text/html');
    const open = async (options: Options) => {
      const worker = await release('1', options);
      const { '/': _, ...others } = server;
      server = others;
      const answer = (await worker.ask('/', { mode: 'navigate' }))!;
      return answer.type === 'error' ? 'error' : answer.headers.get('location');
    };
    expect(await open({ files: ['en/'], lazy: ['it/'] })).toBe(`${ORIGIN}/en/`);
    expect(await open({ files: [], lazy: ['it/', 'en/'] })).toBe('error');
  });

  it('are documents opened by a link among the pages of the server too', async () => {
    publish('/terms.pdf', 'terms', 'application/pdf');
    const worker = await release('1', { files: ['offline.html'], lazy: ['terms.pdf'], pages: 'network', offline: 'offline.html' });
    const open = (preload?: Response) => use(worker, '/terms.pdf', { mode: 'navigate', preload });
    expect(await open(new Response('terms'))).toBe('terms');
    server = {};
    expect(await open()).toBe('terms');
  });
});

describe('the pages of the version before', () => {
  const path = '/i18n/en.json';
  const files = ['./', 'assets/main.js', 'i18n/en.json'];
  const open = (id: string, url = '/', type = 'window') => void clients.push({ id, type, url: `${ORIGIN}${url}` });
  const compare = async (worker: Started, id: string, ...scripts: string[]) => (await worker.message({ type: 'pwa:version', scripts: scripts.map(script => `${ORIGIN}${script}`) }, id))[0];
  const restart = (version: string, options: Options = { files }) => start(scope => runServiceWorker(scope, config(version, options)));

  /** Releases a version whose translations are its own. */
  const releaseWith = (version: string, options: Options = {}): Promise<Started> => {
    publish(path, version, 'application/json');
    return release(version, { files, ...options });
  };

  it('keep the files of the public folder, whose names do not change', async () => {
    await releaseWith('1');
    open('page', '/orders/3?all');
    open('worker', '/assets/worker.js', 'worker');
    let worker = await releaseWith('2');
    for (let started = 0; started < 2; started++) {
      expect(await read(worker.ask(path, { client: 'page' }))).toBe('1');
      expect(await read(worker.ask(path, { client: 'worker' }))).toBe('1');
      expect(await read(worker.ask(path))).toBe('2');
      // With the browser stopping it meanwhile
      worker = restart('2');
    }

    // One the browser removed
    caches.stores.get('pwa|/|1')!.delete(`${ORIGIN}${path}`);
    expect(await read(worker.ask(path, { client: 'page' }))).toBe('2');
  });

  it('get the parts of their own file', async () => {
    const files = ['./', 'song.mp3'];
    publish('/song.mp3', 'first', 'audio/mpeg');
    await release('1', { files }, '/', slice);
    clients = [{ id: 'old', type: 'window', url: `${ORIGIN}/` }];
    publish('/song.mp3', 'second', 'audio/mpeg');
    const worker = await release('2', { files }, '/', slice);
    const headers = { range: 'bytes=0-2' };
    expect(await read(worker.ask('/song.mp3', { headers, client: 'old' }))).toBe('fir');
    expect(await read(worker.ask('/song.mp3', { headers }))).toBe('sec');
  });

  it('keep a script the new version leaves out, which the server wrote again', async () => {
    publish('/config.js', 'one');
    await release('1', { files: ['./', 'config.js'] });
    open('page');
    publish('/config.js', 'two');
    const worker = await release('2', { files: ['./'] });
    expect(await read(worker.ask('/config.js', { destination: 'script', client: 'page' }))).toBe('one');
    expect(await read(worker.ask('/config.js', { destination: 'script' }))).toBe('two');
  });

  it('are told of the new version when their scripts did not change', async () => {
    await releaseWith('1');
    open('page');
    const worker = await releaseWith('2');
    expect(await compare(worker, 'page', '/assets/main.js')).toBe('older');
    expect(await compare(worker, 'new', '/assets/main.js')).toBe('same');
  });

  it.each([
    ['ask for a file', async (worker: Started) => expect(await read(worker.ask(path, { client: 'page' }))).toBe('1')],
    ['ask which version they are of', async (worker: Started) => expect(await compare(worker, 'page', '/assets/main.js')).toBe('older')]
  ])('are known when they %s before the browser sends `activate`', async (_, ask) => {
    await releaseWith('1');
    open('page');
    publish(path, '2', 'application/json');
    const worker = start(scope => runServiceWorker(scope, config('2', { files })));
    await worker.send('install');
    await ask(worker);
    await worker.send('activate');
    await ask(worker);
    await ask(restart('2'));
  });

  it('are not the ones loaded without a worker, taken over by this one', async () => {
    await releaseWith('1');
    publish(path, '2', 'application/json');
    const worker = start(scope => runServiceWorker(scope, config('2', { files })));
    vi.mocked(worker.scope.clients.claim).mockImplementation(async () => open('hard'));
    await worker.send('install');
    await worker.send('activate');
    expect(await compare(worker, 'hard', '/assets/main.js')).toBe('same');
    expect(await read(worker.ask(path, { client: 'hard' }))).toBe('2');
  });

  it('are not the ones the server answered, which may be of this version', async () => {
    const options: Options = { serverPaths: [patternToRegExp('admin/**')], excludedPages: ['help/'] };
    await releaseWith('1', options);
    for (const url of ['/admin/users', '/help/', '/users/john.doe']) {
      open(url, url);
    }

    clients.push({ id: 'frame', type: 'window', url: 'about:srcdoc' });
    const worker = await releaseWith('2', options);
    for (const { id } of clients) {
      expect(await read(worker.ask(path, { client: id }))).toBe('2');
    }
  });

  it('are, among the ones of a server, the ones with its scripts, once they ask', async () => {
    const options: Options = { files: files.slice(1), pages: 'network' };
    await releaseWith('1', options);
    open('old');
    open('new');
    publish('/assets/next.js', 'next');
    const next: Options = { files: ['assets/next.js', 'i18n/en.json'], pages: 'network' };
    const worker = await releaseWith('2', next);
    expect(await compare(worker, 'new', '/assets/next.js')).toBe('same');
    expect(await compare(worker, 'old', '/assets/main.js')).toBe('older');
    for (const started of [worker, restart('2', next)]) {
      expect(await read(started.ask(path, { client: 'new' }))).toBe('2');
      expect(await read(started.ask(path, { client: 'old' }))).toBe('1');
    }
  });

  it('are the ones of this version again when a release goes back to it', async () => {
    await releaseWith('1');
    open('first');
    await releaseWith('2');
    open('second');
    const worker = await releaseWith('1');
    expect(await read(worker.ask(path, { client: 'first' }))).toBe('1');
    expect(await read(worker.ask(path, { client: 'second' }))).toBe('2');
  });
});

describe('removeServiceWorker', () => {
  it('removes what the application stored, then the worker', async () => {
    await release('1');
    publish('/it/', 'pagina', 'text/html');
    await release('1', { files: ['./'] }, '/it/');
    const worker = start(removeServiceWorker);
    await worker.send('install');
    expect(worker.scope.skipWaiting).toHaveBeenCalledOnce();
    await worker.send('activate');
    expect(await caches.keys()).toEqual(['pwa|/it/|1']);
    expect(worker.scope.registration.unregister).toHaveBeenCalledOnce();
    expect(await worker.message({ type: 'pwa:version', scripts: [] })).toEqual(['older']);
    expect(await worker.message({ type: 'mine' })).toEqual([]);
    expect(await worker.message(undefined)).toEqual([]);
  });
});
