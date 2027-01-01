import { DIToken, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GuardContext } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import type { ServerPage } from '../../types/server-page.type';
import { isNotFound, notFound } from '../../utils/not-found/not-found.utils';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withGuardTrace } from '../../features/guard-trace/guard-trace.feature';
import { withHead } from '../../features/head/head.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { withServerPaths } from '../../features/server-paths/server-paths.feature';
import { withTitle } from '../../features/title/title.feature';
import type { RouterFeature } from '../../types/router-feature.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router, START, VIEWS } from './router.model';

// The flags of the build read through getters, so that a spec checks what the bundle of a browser leaves out
const flags = vi.hoisted(() => ({ server: true, hydration: true }));
vi.mock('../../utils/build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get HYDRATION() {
    return flags.hydration;
  }
}));

const PAGE = Symbol.for('xaendar.page');
const CONNECTED = Symbol.for('xaendar.connected');
const DISPOSED = Symbol.for('xaendar.disposed');

/**
 * A custom element class standing for a page: the server never constructs it here.
 */
const page = (name: string) => ({ [name]: class { } })[name] as unknown as CustomElementConstructor;
const Home = page('Home');
const User = page('User');
const Missing = page('Missing');
const Failed = page('Failed');
const Lazy = page('Lazy');

const SESSION = new DIToken<{ readonly user?: string }>('SESSION');
const guardSignals = new Array<AbortSignal>();

const ROUTES: readonly Route[] = [
  { path: '', component: Home, title: 'Home' },
  { path: 'users/:id', component: User, title: ({ params }) => `User ${params.id}` },
  { path: 'lazy', load: () => Promise.resolve(Lazy) },
  { path: 'account', component: User, canActivate: [({ inject: read, signal }) => {
    guardSignals.push(signal);
    return read(SESSION).user ? true : '/login';
  }] },
  { path: 'admin', component: User, canActivate: [() => false] },
  { path: 'old', redirectTo: '/users/1' },
  { path: 'broken', component: User, errorComponent: Failed, preload: { user: () => {
    throw new Error('down');
  } } },
  { path: 'gone', component: User, errorComponent: Failed, preload: { user: () => {
    throw notFound();
  } } },
  { path: 'crash', component: User, preload: { user: () => {
    throw new Error('crash');
  } } },
  { path: 'items/:id', component: User, preload: { item: ({ params }) => Promise.resolve({ id: params.id, tags: ['new'] }) } },
  { path: 'dated', component: User, preload: { at: () => new Date(0) } },
  { path: 'shop', children: [{ path: '**', component: Missing, status: 410 }] },
  { path: '**', component: Missing, status: 404 }
];

/**
 * A document of a page rendered on the server, holding the page as `@xaendar/ssr` gives it.
 */
type ServerDocument = { readonly nodeType: 9, readonly parentNode: null, readonly [PAGE]?: ServerPage };

const documents = new Array<ServerDocument>();

/**
 * Renders a request with the router: its root started on a document of the server, as `renderPage` does.
 *
 * @param url - The URL of the request.
 * @param options - The base of the page, its signal and the status the entry set, the providers of the root and the
 *   options of the router.
 * @returns The document, its page and its router.
 */
async function render(url: string | undefined, options: { base?: string, signal?: AbortSignal, status?: number, request?: Request, headers?: Record<string, string | string[]>, providers?: readonly unknown[], features?: readonly RouterFeature[], routes?: readonly Route[] } = {}): Promise<{ document: ServerDocument, page: ServerPage, router: Router }> {
  const served: ServerPage = { url, base: options.base ?? '/', signal: options.signal, request: options.request, state: {}, status: options.status, headers: options.headers };
  const document: ServerDocument = { nodeType: 9, parentNode: null, [PAGE]: served };
  documents.push(document);
  // each page is its own request: the root gets the providers of its table
  resetRoot();
  provideRoot([...provideRouter(options.routes ?? ROUTES, withPreloads(), ...(options.features ?? [])), ...(options.providers ?? [])] as never);
  await (globalThis as unknown as Record<symbol, (node: object, run: (fn: () => unknown) => unknown) => unknown>)[CONNECTED](document, fn => fn());
  return { document, page: served, router: inject(document as unknown as Node, Router) };
}

beforeAll(() => {
  loadSignals();
});

afterEach(() => {
  for (const document of documents.splice(0)) {
    (globalThis as unknown as Record<symbol, (node: object) => void>)[DISPOSED](document);
  }

  resetRoot();
  guardSignals.length = 0;
  flags.server = true;
});

describe('Router on the server', () => {
  it('renders the route of the request, answering 200 with its title, without a document nor a Navigation API', async () => {
    expect(typeof document).toBe('undefined');

    const { page: served, router } = await render('/users/7?tab=orders', { features: [withTitle(title => `${title} · Shop`)] });

    expect(router.path()).toBe('/users/7');
    expect(router.params()).toEqual({ id: '7' });
    expect(router.query()).toEqual({ tab: 'orders' });
    expect(router[VIEWS]().map(view => view.component)).toEqual([User]);
    expect(served).toMatchObject({ status: 200, title: 'User 7 · Shop' });
    expect(router.navigating()).toBeNull();
  });

  it('reads the table once for all the requests, loading a lazy route once, each page keeping its own parameters', async () => {
    const load = vi.fn(() => Promise.resolve(Lazy));
    const path = vi.fn(() => 'items/:id');
    const routes: Route[] = [{ get path() {
      return path();
    }, load }];
    const first = await render('/items/1', { routes });
    const reads = path.mock.calls.length;
    const second = await render('/items/2', { routes });

    expect(path).toHaveBeenCalledTimes(reads);
    expect(load).toHaveBeenCalledTimes(1);
    expect([first, second].map(({ router }) => router.params())).toEqual([{ id: '1' }, { id: '2' }]);
    expect(second.router[VIEWS]().map(view => view.component)).toEqual([Lazy]);
  });

  it('makes the relative links of a guard and a preload from the URL of the request', async () => {
    const links = new Array<string>();
    const link = ({ inject: read }: Pick<GuardContext, 'inject'>): true => {
      links.push(read(Router).href('?sort=a', { queryHandling: 'merge' }));
      return true;
    };
    await render('/list?page=2', { routes: [{ path: 'list', component: User, canActivate: [link], preload: { link } }] });
    expect(links).toEqual(['/list?page=2&sort=a', '/list?page=2&sort=a']);
  });

  it('gives the layout around an error page its values', async () => {
    const routes: Route[] = [
      { path: 'account', component: User, preload: { account: () => Promise.resolve('Ada') }, children: [
        { path: 'orders', component: User, errorComponent: Missing, preload: { orders: () => Promise.reject(notFound()) } }
      ] }
    ];
    const { page: served, router } = await render('/account/orders', { routes });

    expect(router[VIEWS]().map(view => view.component)).toEqual([User, Missing]);
    expect(router.preloaded()).toEqual({ account: 'Ada' });
    expect(served.status).toBe(404);
  });

  it('writes the head of the page, leaving what it does not give', async () => {
    const { page: served } = await render('/users/7', { features: [withHead(({ path, params }) => ({
      lang: 'it',
      dir: 'rtl',
      links: [{ rel: 'canonical', href: `https://shop.example${path}` }],
      meta: [{ name: 'description', content: `User ${params.id}` }]
    }))] });
    expect(served).toMatchObject({ lang: 'it', dir: 'rtl', links: [{ rel: 'canonical', href: 'https://shop.example/users/7' }], meta: [{ name: 'description', content: 'User 7' }] });

    // the structured data, and the origin: the one given, else the request's, else none known
    const seen = new Array<string>();
    const head = ({ origin, url }: { origin: string, url: string }): { jsonLd: unknown[] } => (seen.push(`${origin} ${url}`), { jsonLd: [{ '@type': 'Person' }] });
    expect((await render('/shop/users/7?x=1', { base: '/shop/', features: [withHead(head, { origin: 'https://shop.example' })] })).page.jsonLd).toEqual([{ '@type': 'Person' }]);
    await render('/users/7', { features: [withHead(head)], request: new Request('https://www.shop.example/users/7') });
    await render('/users/7', { features: [withHead(head)] });
    expect(seen).toEqual(['https://shop.example https://shop.example/shop/users/7', 'https://www.shop.example https://www.shop.example/users/7', 'http://localhost http://localhost/users/7']);

    // null, which data typed as a text may hold, leaves the language and the direction the page has too
    const missing = null as unknown as 'ltr';
    const { page: untold } = await render('/', { features: [withHead(() => ({ lang: missing, dir: missing }))] });
    expect(untold).not.toHaveProperty('lang');
    expect(untold).not.toHaveProperty('dir');

    const { page: partial } = await render('/', { features: [withHead(() => ({}))] });
    expect(partial).not.toHaveProperty('lang');
    expect(partial).not.toHaveProperty('dir');
    expect(partial).not.toHaveProperty('links');
    expect(partial).not.toHaveProperty('meta');
    expect(partial).not.toHaveProperty('jsonLd');
  });

  it('reads the paths from the base of the page, as the folder of its <base href>', async () => {
    const { page: served, router } = await render('/shop/users/3', { base: '/shop/' });

    expect(router.path()).toBe('/users/3');
    expect(router.href('/users/4')).toBe('/shop/users/4');
    expect(served.status).toBe(200);
    expect((await render('/app/users/3', { base: '/app/index.html' })).router.path()).toBe('/users/3');
  });

  it('renders no route and answers 404 for an URL out of the base', async () => {
    const { page: served, router } = await render('/other/users/3', { base: '/shop/' });

    expect(router[VIEWS]()).toEqual([]);
    expect(served.status).toBe(404);
  });

  it('answers the status of the innermost route declaring one, 404 for no route matched', async () => {
    expect((await render('/nowhere')).page.status).toBe(404);
    expect((await render('/shop/old-item')).page.status).toBe(410);
    expect((await render('/nowhere', { routes: [{ path: '', component: Home }] })).page.status).toBe(404);
    const plain = await render('/', { routes: [{ path: '', component: Home }] });
    expect(plain.page.status).toBe(200);
    expect(plain.page).not.toHaveProperty('title');
  });

  it('loads the class of a lazy route before answering', async () => {
    const { page: served, router } = await render('/lazy');

    expect(router[VIEWS]().map(view => view.component)).toEqual([Lazy]);
    expect(served.status).toBe(200);
  });

  it('guards the request with the root of the page and its signal, rendering the route allowed', async () => {
    const signal = new AbortController().signal;
    const { page: served, router } = await render('/account', { signal, providers: [{ token: SESSION, value: { user: 'ada' } }] });

    expect(router.path()).toBe('/account');
    expect(served.status).toBe(200);
    expect(guardSignals).toEqual([signal]);
  });

  it('answers a redirection of a guard or of a route with 302 and its location, base included, rendering no route', async () => {
    const guarded = await render('/shop/account?from=menu', { base: '/shop/', providers: [{ token: SESSION, value: {} }] });

    expect(guarded.page).toMatchObject({ status: 302, location: '/shop/login' });
    expect(guarded.router[VIEWS]()).toEqual([]);
    expect(guardSignals[0]).toBeInstanceOf(AbortSignal);
    expect((await render('/old')).page).toMatchObject({ status: 302, location: '/users/1' });
  });

  it('answers a guard asking for a query of a page whose path starts with // with a location of the site', async () => {
    const { page: served } = await render('http://localhost//step/evil', { routes: [{ path: 'step/:id', component: Home, canActivate: [({ query }) => query['step'] ? true : '?step=1'] }] });

    expect(served.status).toBe(302);
    expect(new URL(served.location!, 'https://shop.example').href).toBe('https://shop.example//step/evil?step=1');
  });

  it('answers 403 for an URL a guard refuses, rendering no route', async () => {
    const { page: served, router } = await render('/admin');

    expect(served.status).toBe(403);
    expect(router[VIEWS]()).toEqual([]);
  });

  it('answers 404 for the error page of notFound(), 500 for another one, whose error is written to the log', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const gone = await render('/gone');
    expect(gone.page.status).toBe(404);
    expect(gone.router[VIEWS]().map(view => view.component)).toEqual([Failed]);
    expect(gone.page.title).toBeUndefined();

    expect(written).not.toHaveBeenCalled();
    expect((await render('/broken')).page.status).toBe(500);
    expect(written).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
    written.mockRestore();
  });

  it('writes the title of an error page into the response: its own, the one of withErrorComponent(), the one of the route above', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const features = [withTitle(title => `${title} · Shop`), withErrorComponent(Failed, { title: ({ error }) => isNotFound(error) ? 'Not found' : 'Failed' })];
    const orders: Route = { path: 'orders', component: User, errorComponent: Failed, errorTitle: 'No orders', children: [
      { path: ':id', component: User, errorTitle: 'Never read', preload: { order: () => Promise.reject(notFound()) } }
    ] };
    const answers = new Array<unknown>();
    for (const url of ['/orders/7', '/gone', '/crash']) {
      const { page: { status, title }, router } = await render(url, { features, routes: [orders, ...ROUTES] });
      answers.push([status, title, router.title()]);
    }

    expect(answers).toEqual([
      [404, 'No orders · Shop', 'No orders'],
      [404, 'Not found · Shop', 'Not found'],
      [500, 'Failed · Shop', 'Failed']
    ]);
    written.mockRestore();
  });

  it('rejects with the error of a route without error page', async () => {
    await expect(render('/crash')).rejects.toThrow('crash');
  });

  it('answers the status a redirect route or a guard gives, the default one for redirects that differ', async () => {
    const routes: Route[] = [
      { path: 'moved', redirectTo: '/new', status: 301 },
      { path: 'twice', redirectTo: '/moved', status: 301 },
      { path: 'mixed', redirectTo: '/moved', status: 308 },
      { path: 'guarded', component: User, canActivate: [() => ({ path: '/new', status: 307 })] },
      { path: 'plain', component: User, canActivate: [() => '/moved'] },
      { path: 'new', component: Home }
    ];
    expect((await render('/moved', { routes })).page).toMatchObject({ status: 301, location: '/new' });
    expect((await render('/twice', { routes })).page).toMatchObject({ status: 301, location: '/new' });
    expect((await render('/mixed', { routes })).page).toMatchObject({ status: 302, location: '/new' });
    expect((await render('/guarded', { routes })).page).toMatchObject({ status: 307, location: '/new' });
    expect((await render('/plain', { routes })).page).toMatchObject({ status: 302, location: '/new' });
  });

  it('answers a redirect out of the application a guard asks for, with its origin', async () => {
    const routes: Route[] = [
      { path: 'sso', component: User, canActivate: [({ url }) => ({ url: `https://id.example.com/login?return=${encodeURIComponent(url)}`, status: 303 })] },
      { path: 'legacy', component: User, canActivate: [() => ({ url: 'http://localhost/elsewhere' })] },
      { path: 'script', component: User, errorComponent: Failed, canActivate: [() => ({ url: 'javascript:alert(1)' })] },
      { path: 'relative', component: User, canActivate: [() => ({ url: '/login' })] }
    ];
    const sso = await render('/shop/sso?x=1', { routes, base: '/shop/' });
    expect(sso.page).toMatchObject({ status: 303, location: 'https://id.example.com/login?return=%2Fsso%3Fx%3D1' });
    expect(sso.router[VIEWS]()).toEqual([]);
    expect((await render('/shop/legacy', { routes, base: '/shop/' })).page).toMatchObject({ status: 302, location: 'http://localhost/elsewhere' });
    await expect(render('/script', { routes })).rejects.toThrow('a guard redirects out of the application to an absolute http: or https: URL, not "javascript:alert(1)"');
    await expect(render('/relative', { routes })).rejects.toThrow(TypeError);

    // with an error page for them, the URL asked for answers it: never a redirect to itself
    for (const url of ['/script', '/relative', '/out']) {
      const failed = await render(url, { routes: [...routes, { path: 'out', component: User, canActivate: [() => ({ path: 'https://evil.example/x', status: 301 })] }], features: [withErrorComponent(Failed)] });
      expect(failed.page).toMatchObject({ status: 500 });
      expect(failed.page.location).toBeUndefined();
      expect(failed.router[VIEWS]().map(view => view.component)).toEqual([Failed]);
    }
  });

  it('answers a redirect to a path left to the server without its origin, matching no route for it', async () => {
    const user = vi.fn(() => 'ada');
    const routes: Route[] = [
      { path: 'account', component: User, canActivate: [() => ({ path: '/auth/login', status: 303 })] },
      { path: 'old', redirectTo: '/auth/login' },
      { path: '**', component: Home, preload: { user } }
    ];
    const features = [withServerPaths('auth/**')];
    expect((await render('/shop/account', { routes, features, base: '/shop/' })).page).toMatchObject({ status: 303, location: '/shop/auth/login' });
    expect((await render('/old?tab=a', { routes, features })).page).toMatchObject({ status: 302, location: '/auth/login?tab=a' });
    expect(user).not.toHaveBeenCalled();
  });

  it('gives the guards and the preloads the request of the page', async () => {
    const seen = new Array<Request | undefined>();
    const routes: Route[] = [{
      path: 'account',
      component: User,
      canActivate: [({ request }) => (seen.push(request), /(^|; )session=/.test(request?.headers.get('cookie') ?? '') || '/login')],
      preload: { user: ({ request }) => (seen.push(request), 'Ada') }
    }, { path: 'login', component: Home }];
    const request = new Request('http://localhost/account', { headers: { cookie: 'theme=dark; session=1' } });
    expect((await render('/account', { routes, request })).page.status).toBe(200);
    expect(seen).toEqual([request, request]);
    expect((await render('/account', { routes })).page).toMatchObject({ status: 302, location: '/login' });
  });

  it('adds the headers of the routes shown to the ones of the page, the innermost winning and the entry keeping its own', async () => {
    const routes: Route[] = [
      { path: 'docs', headers: { 'Cache-Control': 'max-age=60', Vary: 'Cookie' }, children: [
        { path: 'draft', component: User, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
        { path: 'plain', component: User },
        { path: 'broken', component: User, errorComponent: Failed, headers: { 'Cache-Control': 'max-age=60' }, preload: { value: () => {
          throw new Error('down');
        } } },
        { path: 'closed', component: User, canActivate: [() => false] }
      ] },
      { path: '', component: Home }
    ];
    expect((await render('/docs/draft', { routes })).page.headers).toEqual({ 'cache-control': 'no-store', vary: 'Cookie', 'x-robots-tag': 'noindex' });
    expect((await render('/docs/plain', { routes, status: 203, headers: { Vary: 'Accept' } })).page).toMatchObject({ status: 203, headers: { 'cache-control': 'max-age=60', Vary: 'Accept, Cookie' } });
    // a name is one whatever its case: the innermost route's, the entry's as it wrote it, what the page varies with added to it
    const cased: Route[] = [{ path: '', headers: { 'Cache-Control': 'public', VARY: 'Cookie' }, children: [{ path: '', component: User, headers: { 'cache-control': 'no-store' } }] }];
    expect((await render('/', { routes: cased, headers: { Vary: 'Accept' } })).page.headers).toEqual({ 'cache-control': 'no-store', Vary: 'Accept, Cookie' });
    expect((await render('/', { routes })).page.headers).toBeUndefined();
    expect((await render('/docs/broken', { routes })).page.headers).toEqual({});
    expect((await render('/docs/closed', { routes })).page.headers).toBeUndefined();
  });

  it('tells the preloads the Cache-Control the page is sent with, and takes it back from a page that shows an error', async () => {
    const seen = new Array<unknown>();
    const look = (): string => {
      const { headers } = documents.at(-1)![PAGE]!;
      seen.push(headers && { ...headers });
      return 'read';
    };
    const routes: Route[] = [{ path: 'news', headers: { 'Cache-Control': 'no-store' }, preload: { menu: look }, children: [
      { path: 'article', component: User, headers: { 'X-Robots-Tag': 'all', 'CACHE-CONTROL': 'public, s-maxage=600' }, preload: { article: look } },
      { path: 'mine', component: User, headers: { 'Cache-Control': 'public' }, canActivate: [({ response }) => (response!.headers.set('Cache-Control', 'private'), true)], preload: { article: look } },
      { path: 'list', component: User },
      { path: 'broken', component: User, errorComponent: Failed, headers: { 'Cache-Control': 'public' }, preload: { article: () => Promise.reject(new Error('down')) } },
      { path: 'cdn', component: User, headers: { 'Cache-Control': 'private', 'CDN-Cache-Control': 'max-age=600' }, preload: { article: look } }
    ] }, { path: 'plain', component: User, preload: { value: look } }];
    const headers = async (path: string, entry?: Record<string, string>): Promise<unknown> => (await render(path, { routes, headers: entry })).page.headers;

    expect(await headers('/news/article')).toEqual({ 'cache-control': 'public, s-maxage=600', 'x-robots-tag': 'all' });
    expect(seen.splice(0)).toEqual([{ 'cache-control': 'public, s-maxage=600' }, { 'cache-control': 'public, s-maxage=600' }]);
    expect(await headers('/news/mine')).toEqual({ 'cache-control': 'private' });
    expect(seen.splice(0)).toEqual([{ 'cache-control': 'private' }, { 'cache-control': 'private' }]);
    await headers('/news/list', { Vary: 'Cookie' });
    expect(seen.splice(0)).toEqual([{ 'cache-control': 'no-store', Vary: 'Cookie' }]);
    await headers('/news/list', { 'Cache-Control': 'max-age=5' });
    expect(seen.splice(0)).toEqual([{ 'Cache-Control': 'max-age=5' }]);
    // The header a CDN reads in its place too
    expect(await headers('/news/cdn')).toEqual({ 'cache-control': 'private', 'cdn-cache-control': 'max-age=600' });
    expect(seen.splice(0)).toEqual(new Array(2).fill({ 'cache-control': 'private', 'cdn-cache-control': 'max-age=600' }));
    expect(await headers('/plain')).toBeUndefined();
    expect(seen.splice(0)).toEqual([undefined]);
    expect(await headers('/news/broken')).toEqual({});
    expect(await headers('/news/broken', { Vary: 'Cookie' })).toEqual({ Vary: 'Cookie' });
  });

  it('asks the browser not to keep a page a guard let a visitor see, unless its routes, its guards or the entry say how', async () => {
    const guard = () => true;
    const routes: Route[] = [
      { path: 'guarded', component: User, canActivate: [guard] },
      { path: 'hidden', component: User, canMatch: [() => false] },
      { path: 'cached', component: User, canActivate: [guard], headers: { 'Cache-Control': 'max-age=60' } },
      { path: 'answered', component: User, canActivate: [({ response }) => (response!.headers.set('Cache-Control', 'private'), true)] },
      { path: 'closed', component: User, canActivate: [() => false] },
      { path: 'loaded', component: User, preload: { value: () => 1 } }
    ];
    const headers = async (path: string, more: object = {}): Promise<unknown> => (await render(path, { routes, request: new Request(`http://localhost${path}`), ...more })).page.headers;
    expect(await headers('/guarded')).toEqual({ 'cache-control': 'no-store' });
    expect(await headers('/hidden', { headers: { Vary: 'Cookie' } })).toEqual({ Vary: 'Cookie', 'cache-control': 'no-store' });
    expect(await headers('/closed')).toEqual({ 'cache-control': 'no-store' });
    expect(await headers('/cached')).toEqual({ 'cache-control': 'max-age=60' });
    expect(await headers('/answered')).toEqual({ 'cache-control': 'private' });
    expect(await headers('/guarded', { headers: { 'Cache-Control': 'public' } })).toEqual({ 'Cache-Control': 'public' });
    expect(await headers('/loaded')).toBeUndefined();
    // a page written ahead answers no visitor
    expect(await headers('/guarded', { request: undefined })).toBeUndefined();
    // the trace tells what the guards answer, and changes nothing of it
    expect(await headers('/guarded', { features: [withGuardTrace(() => {})] })).toEqual({ 'cache-control': 'no-store' });
  });

  it('keeps from the caches a page a guard let the visitor see, whatever a route above the guard gives, the headers of the guarded route kept', async () => {
    const seen: unknown[] = [];
    const guard = ({ request }: { readonly request: Request | undefined }): boolean => !request || request.headers.has('cookie');
    const routes: Route[] = [{ path: 'products', headers: { 'Cache-Control': 'public, max-age=300', 'CDN-Cache-Control': 'max-age=600', 'Edge-Control': 'max-age=600', 'X-Accel-Expires': '600', 'X-Section': 'products' }, children: [
      { path: ':id', component: User },
      { path: ':id/edit', component: User, canActivate: [guard], preload: { draft: () => {
        seen.push({ ...documents.at(-1)![PAGE]!.headers });
        return 1;
      } } },
      { path: ':id/stock', canActivate: [guard], headers: { 'Cache-Control': 'private' }, children: [{ path: '', component: User }, { path: 'all', component: User, headers: { 'Cache-Control': 'public' } }] },
      { path: ':id/price', component: User, canMatch: [() => false] },
      { path: ':id/price', component: Home }
    ] }];
    const headers = async (url: string, request: Request | undefined = new Request(`http://localhost${url}`, { headers: { cookie: 'session=Ada' } })) => (await render(url, { routes, request })).page.headers;

    expect(await headers('/products/7')).toEqual({ 'cache-control': 'public, max-age=300', 'cdn-cache-control': 'max-age=600', 'edge-control': 'max-age=600', 'x-accel-expires': '600', 'x-section': 'products' });
    expect(await headers('/products/7/edit')).toEqual({ 'cache-control': 'no-store', 'x-section': 'products' });
    // the preloads ask what they need for the visitor
    expect(seen).toEqual([{}]);
    expect(await headers('/products/7/stock')).toEqual({ 'cache-control': 'private', 'x-section': 'products' });
    expect(await headers('/products/7/stock/all')).toEqual({ 'cache-control': 'public', 'x-section': 'products' });
    // chosen by a guard as well
    expect(await headers('/products/7/price')).toEqual({ 'cache-control': 'no-store', 'x-section': 'products' });
    // written by `xd prerender`, for nobody
    expect((await render('/products/7/edit', { routes })).page.headers).toEqual({ 'cache-control': 'public, max-age=300', 'cdn-cache-control': 'max-age=600', 'edge-control': 'max-age=600', 'x-accel-expires': '600', 'x-section': 'products' });
  });

  it('keeps from the caches a page sent with a cookie a guard or a preload wrote, unless its headers do already', async () => {
    const seen: unknown[] = [];
    const renew = ({ response }: GuardContext): true => (response!.headers.append('Set-Cookie', 'session=Ada'), true);
    const routes: Route[] = [
      { path: 'blog', canActivate: [renew], children: [
        { path: '', component: User, headers: { 'Cache-Control': 'public', 'X-Accel-Expires': '600', 'X-Section': 'blog' }, preload: { posts: () => {
          seen.push({ ...documents.at(-1)![PAGE]!.headers });
          return 1;
        } } },
        { path: 'mine', component: User, headers: { 'Cache-Control': 'private, max-age=60', 'X-Accel-Expires': '0' } }
      ] },
      { path: 'basket', component: User, headers: { 'Cache-Control': 'public' }, preload: { basket: ({ response }) => response!.headers.append('Set-Cookie', 'basket=1') } },
      { path: 'plain', component: User, preload: { basket: ({ response }) => response!.headers.append('Set-Cookie', 'basket=1') } },
      { path: 'static', component: User, headers: { 'Cache-Control': 'public', 'Set-Cookie': 'seen=1' } }
    ];
    const headers = async (url: string, given?: Record<string, string>) => (await render(url, { routes, headers: given, request: new Request(`http://localhost${url}`) })).page.headers;

    expect(await headers('/blog')).toEqual({ 'cache-control': 'no-store', 'x-section': 'blog', 'set-cookie': ['session=Ada'] });
    // the preloads after the guard ask what they need for the visitor
    expect(seen).toEqual([{}]);
    expect(await headers('/blog/mine')).toEqual({ 'cache-control': 'private, max-age=60', 'x-accel-expires': '0', 'set-cookie': ['session=Ada'] });
    expect(await headers('/basket')).toEqual({ 'cache-control': 'no-store', 'set-cookie': ['basket=1'] });
    expect(await headers('/plain')).toEqual({ 'set-cookie': ['basket=1'] });
    // the entry's too
    expect(await headers('/plain', { 'CDN-Cache-Control': 'max-age=600' })).toEqual({ 'cache-control': 'no-store', 'set-cookie': ['basket=1'] });
    // the same for everyone
    expect(await headers('/static')).toEqual({ 'cache-control': 'public', 'set-cookie': ['seen=1'] });
    // written by `xd prerender`, which leaves the cookie out
    expect((await render('/basket', { routes })).page.headers).toEqual({ 'cache-control': 'public', 'set-cookie': ['basket=1'] });
  });

  it('never sends the headers the server writes itself, from a route nor from a guard', async () => {
    // @ts-expect-error: the type of the headers of a route refuses them as usually written
    const refused: Route = { path: 'typed', component: User, headers: { 'Content-Type': 'text/plain' } };
    // @ts-expect-error: as it refuses the one of a redirect
    const located: Route = { path: 'located', component: User, headers: { location: '/elsewhere' } };
    // a record built elsewhere, or a case the type does not list: left out all the same
    const loose: Record<string, string> = { 'cOnTeNt-TyPe': 'text/plain', 'LoCaTiOn': '/elsewhere', 'Cache-Control': 'no-store' };
    const routes: Route[] = [
      refused,
      located,
      { path: 'loose', component: User, headers: loose },
      { path: 'guarded', component: User, canActivate: [({ response }) => {
        response!.headers.set('Content-Type', 'text/plain');
        response!.headers.set('Location', '/elsewhere');
        response!.headers.set('Vary', 'Cookie');
        return true;
      }] },
      { path: 'only', component: User, canActivate: [({ response }) => {
        response!.headers.set('content-type', 'text/plain');
        return true;
      }] }
    ];

    expect((await render('/typed', { routes })).page.headers).toBeUndefined();
    expect((await render('/located', { routes })).page.headers).toBeUndefined();
    expect((await render('/loose', { routes })).page.headers).toEqual({ 'cache-control': 'no-store' });
    expect((await render('/guarded', { routes })).page.headers).toEqual({ vary: 'Cookie' });
    expect((await render('/only', { routes })).page.headers).toBeUndefined();
  });

  it('gives the guards and the preloads the response of the page: its headers over the routes\', each cookie apart, and its status', async () => {
    const routes: Route[] = [
      { path: 'account', component: User, headers: { 'Cache-Control': 'max-age=60', Vary: 'Accept' }, canActivate: [({ response }) => {
        response!.headers.append('Set-Cookie', 'session=1; Path=/');
        response!.headers.append('Set-Cookie', 'seen=1');
        response!.headers.set('Cache-Control', 'private');
        response!.headers.set('X-Entry', 'guard');
        return true;
      }], preload: { value: ({ response }) => (response!.status = 203, 1) } },
      { path: 'login', component: User },
      { path: 'private', component: User, canActivate: [({ response }) => (response!.headers.append('set-cookie', 'from=/private'), '/login')] },
      { path: 'paywall', component: User, canActivate: [({ response }) => (response!.status = 402, false)] },
      { path: 'gone', component: User, errorComponent: Failed, preload: { value: ({ response }) => {
        response!.status = 410;
        response!.headers.set('x-robots-tag', 'noindex');
        throw notFound();
      } } },
      { path: 'down', component: User, canActivate: [({ response }) => {
        response!.headers.set('retry-after', '120');
        throw new Error('down');
      }] }
    ];

    expect((await render('/account', { routes, headers: { 'X-Entry': 'entry' } })).page).toMatchObject({
      status: 203,
      headers: { 'cache-control': 'private', vary: 'Accept', 'set-cookie': ['session=1; Path=/', 'seen=1'], 'X-Entry': 'entry' }
    });
    // a redirect answers its own status, with the cookies given
    expect((await render('/private', { routes })).page).toMatchObject({ status: 302, location: '/login', headers: { 'set-cookie': ['from=/private'] } });
    expect((await render('/paywall', { routes })).page.status).toBe(402);
    expect((await render('/gone', { routes })).page).toMatchObject({ status: 410, headers: { 'x-robots-tag': 'noindex' } });
    // the entry's status stays, and a start a guard rejects keeps the headers given
    expect((await render('/gone', { routes, status: 200 })).page.status).toBe(200);
    const served: ServerPage = { url: '/down', base: '/', signal: undefined, state: {} };
    const document: ServerDocument = { nodeType: 9, parentNode: null, [PAGE]: served };
    documents.push(document);
    resetRoot();
    provideRoot(provideRouter(routes, withPreloads()) as never);
    await expect((globalThis as unknown as Record<symbol, (node: object, run: (fn: () => unknown) => unknown) => unknown>)[CONNECTED](document, fn => fn())).rejects.toThrow('down');
    expect(served.headers).toEqual({ 'retry-after': '120' });
    // no response in the pages of a table whose guards give none
    expect((await render('/login', { routes })).page.headers).toBeUndefined();
  });

  it('adds up what the page varies with and its cookies: the entry\'s, the routes\' and the guards\'', async () => {
    const routes: Route[] = [
      { path: 'shop', headers: { Vary: 'Accept-Language', 'Set-Cookie': 'shop=1' }, children: [
        { path: 'account', component: User, headers: { vary: 'accept-language, Accept-Encoding', 'set-cookie': 'account=1' }, canActivate: [({ response }) => {
          response!.headers.append('Vary', 'Cookie');
          response!.headers.append('Vary', 'ACCEPT-ENCODING');
          response!.headers.append('Set-Cookie', 'session=1');
          return true;
        }] },
        { path: 'any', component: User, headers: { Vary: '*' } },
        { path: 'plain', component: User }
      ] },
      { path: 'guarded', component: User, canActivate: [({ response }) => (response!.headers.append('Vary', 'Cookie'), response!.headers.append('Set-Cookie', 'seen=1'), true)] }
    ];

    expect((await render('/shop/account', { routes })).page.headers).toEqual({
      'vary': 'Accept-Language, Accept-Encoding, Cookie',
      'set-cookie': ['shop=1', 'account=1', 'session=1']
    });
    // under the name the entry wrote, after its own
    expect((await render('/shop/account', { routes, headers: { 'Vary': ['Origin', 'cookie'], 'Set-Cookie': 'entry=1' } })).page.headers).toEqual({
      'Vary': 'Origin, cookie, Accept-Language, Accept-Encoding',
      'Set-Cookie': ['entry=1', 'shop=1', 'account=1', 'session=1']
    });
    expect((await render('/shop/any', { routes })).page.headers).toEqual({ 'vary': '*', 'set-cookie': ['shop=1'] });
    expect((await render('/shop/plain', { routes, headers: { VARY: 'Origin' } })).page.headers).toEqual({ 'VARY': 'Origin, Accept-Language', 'set-cookie': ['shop=1'] });
    expect((await render('/guarded', { routes, headers: { 'set-cookie': ['entry=1', 'entry=2'] } })).page.headers).toEqual({ 'vary': 'Cookie', 'set-cookie': ['entry=1', 'entry=2', 'seen=1'] });
  });

  it('never changes the headers the entry gives, which it may share between its requests', async () => {
    const cookies = ['region=eu'];
    const shared = { 'set-cookie': cookies, vary: 'Origin' };
    let request = 0;
    const routes: Route[] = [
      { path: 'account', component: User, headers: { 'set-cookie': 'account=1', vary: 'Accept-Language' }, canActivate: [({ response }) => (response!.headers.append('Set-Cookie', `session=${++request}`), response!.headers.append('Vary', 'Cookie'), true)] }
    ];

    expect((await render('/account', { routes, headers: shared })).page.headers).toEqual({
      'set-cookie': ['region=eu', 'account=1', 'session=1'],
      'vary': 'Origin, Accept-Language, Cookie'
    });
    // the next request gets none of the cookies of the first one
    expect((await render('/account', { routes, headers: shared })).page.headers).toEqual({
      'set-cookie': ['region=eu', 'account=1', 'session=2'],
      'vary': 'Origin, Accept-Language, Cookie'
    });
    expect(shared).toEqual({ 'set-cookie': ['region=eu'], vary: 'Origin' });
    expect(shared['set-cookie']).toBe(cookies);
  });

  it('keeps the status and the location the entry set', async () => {
    expect((await render('/nowhere', { status: 503 })).page.status).toBe(503);
    expect((await render('/old', { status: 301 })).page).toMatchObject({ status: 301, location: '/users/1' });
  });

  it('renders nothing for a page without URL, and starts once', async () => {
    const { page: served, router } = await render(undefined);

    expect(router.path()).toBe('/');
    expect(router[VIEWS]()).toEqual([]);
    expect(served.status).toBeUndefined();

    const started = await render('/users/1');
    expect(started.router.start()).toBeUndefined();
    expect(started.router[START](started.document as unknown as Node)).toBeUndefined();
    expect(started.router.path()).toBe('/users/1');
  });

  it('transfers the values preloaded and the routes they are of, as plain JSON, for the browser to reuse', async () => {
    const { page: served } = await render('/shop/items/7?tab=specs', { base: '/shop/' });

    expect(served.state).toEqual({ 'xaendar.router': { base: '/shop/', path: '/items/7', search: '?tab=specs', records: [9], preloads: [{ item: { id: '7', tags: ['new'] } }] } });
    expect(JSON.parse(JSON.stringify(served.state))).toEqual(served.state);
  });

  it('transfers nothing for a page preloading nothing, an URL refused or redirected, an error page or values that are not plain JSON', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect((await render('/', { routes: [{ path: '', component: Home }] })).page.state).toEqual({});
      for (const url of ['/admin', '/old', '/broken', '/dated']) {
        expect((await render(url)).page.state).toEqual({});
      }

      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('runs no guard of the server where the flag of the build says the browser, whose bundle leaves them out', async () => {
    // the class was extended for the server before: only the code the flag guards in place is skipped
    expect((await render('/admin')).page.status).toBe(403);
    flags.server = false;
    expect((await render('/admin')).page.status).toBe(200);
  });
});
