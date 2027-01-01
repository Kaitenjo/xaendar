// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { withHead } from '../../features/head/head.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withTitle } from '../../features/title/title.feature';
import type { RouterFeature } from '../../types/router-feature.type';
import { withAnnouncer } from '../../features/announcer/announcer.feature';
import { isNotFound, notFound } from '../../utils/not-found/not-found.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router } from './router.model';

// The flag of the server read through a getter, so that a spec checks what the bundle of a browser leaves out
const flags = vi.hoisted(() => ({ server: true }));
const site = vi.hoisted(() => ({ origin: undefined as string | undefined }));

vi.mock('../../utils/site-origin/site-origin.utils', () => ({
  get SITE_ORIGIN() {
    return site.origin;
  }
}));

vi.mock('../../utils/build-flags/build-flags.utils', () => ({
  HYDRATION: true,
  get SERVER() {
    return flags.server;
  }
}));

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage, title: 'Home' },
  { path: 'users', title: 'Users', children: [
    { path: '', component: UserPage },
    { path: ':id', component: UserPage, preload: { name: ({ params }) => `User ${params.id}` },
      title: ({ params, query, preloaded }) => `${String(preloaded.name)} (${params.id}) ${query.tab ?? 'profile'}` }
  ] },
  { path: 'untitled', component: UserPage },
  { path: 'nameless', component: UserPage, title: () => null as unknown as string },
  { path: 'broken', component: UserPage, title: 'Broken', errorComponent: ErrorPage, canActivate: [() => { throw new Error('down'); }] },
  { path: 'orders/:id', component: UserPage, errorComponent: ErrorPage, errorTitle: 'No order', preload: { order: () => Promise.reject(notFound('order')) } },
  { path: 'teams/:team', component: UserPage, preload: { team: () => 'Blue' }, children: [
    { path: 'members', component: UserPage, errorComponent: ErrorPage,
      errorTitle: ({ params, query, preloaded, error }) => `${(error as Error).message} ${params.team} ${params.id} ${query.tab} ${String(preloaded.team)}`,
      children: [{ path: ':id', component: UserPage, title: 'Member', preload: { member: () => Promise.reject(notFound('gone')) } }] }
  ] },
  { path: 'lost', component: UserPage, errorTitle: 'Never read', preload: { lost: () => Promise.reject(notFound('lost')) } }
];

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param path - The path, query and fragment shown.
 * @param options - The options of the router.
 * @returns The router.
 */
async function start(path = '/', ...features: readonly RouterFeature[]): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(ROUTES, withPreloads(), ...features));
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('title-home-page', HomePage);
  customElements.define('title-user-page', UserPage);
  customElements.define('title-error-page', ErrorPage);
});

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
  document.head.replaceChildren();
  document.documentElement.removeAttribute('lang');
  document.documentElement.removeAttribute('dir');
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('Router titles', () => {
  it('writes the title of the first URL to the document', async () => {
    const router = await start();
    expect(router.title()).toBe('Home');
    expect(document.title).toBe('Home');
  });

  it('takes the title of the innermost route declaring one', async () => {
    const router = await start();
    await router.navigate('/users');
    expect(router.title()).toBe('Users');
    expect(document.title).toBe('Users');
  });

  it('calls a title function with the parameters, the query and the values preloaded, again when they change', async () => {
    const router = await start();
    await router.navigate('/users/42');
    expect(router.title()).toBe('User 42 (42) profile');
    await router.navigate('?tab=posts');
    expect(document.title).toBe('User 42 (42) posts');
  });

  it('gives back the title of the document, never the one of the page left, for a route and an error page without title', async () => {
    document.title = 'Shop';
    const router = await start();
    expect(document.title).toBe('Home');
    await router.navigate('/untitled');
    expect(router.title()).toBeUndefined();
    expect(document.title).toBe('Shop');
    await router.navigate('/users');
    expect(document.title).toBe('Users');
    await router.navigate('/broken');
    expect(router.error()).toBeInstanceOf(Error);
    expect(router.title()).toBeUndefined();
    expect(document.title).toBe('Shop');
    await router.navigate('/untitled');
    expect(document.title).toBe('Shop');
  });

  it('writes the title of an error page, through the template, then gives back the one of the document', async () => {
    document.title = 'Shop';
    const router = await start('/orders/7', withTitle(title => `${title} · Shop`), withAnnouncer());
    expect(router.title()).toBe('No order');
    expect(document.title).toBe('No order · Shop');
    await router.navigate('/untitled');
    expect(document.title).toBe('Shop');
    await router.navigate('/orders/8');
    expect(document.title).toBe('No order · Shop');
    expect(document.body.querySelector('[aria-live]')?.textContent).toBe('No order · Shop');
  });

  it('calls the title function of an error page with the error and the parameters of the whole route failing', async () => {
    const router = await start('/teams/3/members/9?tab=posts');
    expect(router.title()).toBe('gone 3 9 posts Blue');
    expect(document.title).toBe('gone 3 9 posts Blue');
  });

  it('gives the title of withErrorComponent() to its page and to the error pages of the routes without errorTitle', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const router = await start('/lost', withErrorComponent(ErrorPage, { title: ({ error }) => isNotFound(error) ? 'Not found' : 'Failed' }));
    expect(document.title).toBe('Not found');
    await router.navigate('/broken');
    expect(document.title).toBe('Failed');
    await router.navigate('/orders/7');
    expect(document.title).toBe('No order');
    written.mockRestore();
  });

  it('fails the navigation when the title function of an error page throws, the error shown already written to the console', async () => {
    const written = vi.spyOn(console, 'error').mockReturnValue();
    const router = await start('/', withErrorComponent(ErrorPage, { title: () => { throw new Error('title'); } }));
    await expect(router.navigate('/broken')).rejects.toThrow('title');
    expect((router.error() as Error).message).toBe('down');
    expect(written).toHaveBeenCalledWith(expect.objectContaining({ message: 'down' }));
    await router.navigate('/');
    expect(document.title).toBe('Home');
    written.mockRestore();
  });

  it('gives no error to the title function of a route', async () => {
    const title = vi.fn(() => 'Plain');
    navigation = new FakeNavigation(`${ORIGIN}/`);
    (globalThis as { navigation?: unknown }).navigation = navigation;
    await provideRoot(provideRouter([{ path: '', component: HomePage, title }]));
    expect(title).toHaveBeenLastCalledWith({ params: {}, query: {}, preloaded: {}, error: undefined });
  });

  it('leaves no title, the browser then showing the URL, when the server wrote the title of the first page into the document', async () => {
    document.title = 'Home';
    const router = await start();
    await router.navigate('/untitled');
    expect(document.title).toBe('');
  });

  it('leaves no title after an error page the server wrote the title of', async () => {
    document.title = 'No order';
    const router = await start('/orders/7');
    expect(document.title).toBe('No order');
    await router.navigate('/untitled');
    expect(document.title).toBe('');
  });

  it('keeps the title a page set itself, and takes the one of the document as it is when the first page is shown', async () => {
    document.title = 'Shop';
    const router = await start('/untitled');
    expect(document.title).toBe('Shop');
    // the first page, without title, sets its own: never taken for the one of the document
    document.title = 'Set by the first page';
    await router.navigate('/users');
    expect(document.title).toBe('Users');
    await router.navigate('/untitled');
    expect(document.title).toBe('Shop');
    await router.navigate('/users');
    document.title = 'Set by the page';
    await router.navigate('/untitled');
    expect(document.title).toBe('Set by the page');
    await router.navigate('/users');
    await router.navigate('/untitled');
    expect(document.title).toBe('Shop');
  });

  it('announces the path of a route without title, not the title of the document it gets back', async () => {
    document.title = 'Shop';
    const router = await start('/', withAnnouncer());
    await router.navigate('/untitled');
    expect(document.title).toBe('Shop');
    expect(document.body.querySelector('[aria-live]')?.textContent).toBe('/untitled');
  });

  it('makes the document title with the title option, announcing it', async () => {
    const router = await start('/', withTitle(title => `${title} · Shop`), withAnnouncer());
    expect(document.title).toBe('Home · Shop');
    await router.navigate('/users');
    expect(router.title()).toBe('Users');
    expect(document.title).toBe('Users · Shop');
    expect(document.body.querySelector('[aria-live]')?.textContent).toBe('Users · Shop');
  });
});

describe('Router head', () => {
  /**
   * The elements of the head but the title, which `document.title` creates.
   *
   * @returns Their HTML.
   */
  const headHtml = (): string => Array.from(document.head.children).filter(element => element.localName !== 'title').map(element => element.outerHTML).join('');
  const head: Parameters<typeof withHead>[0] = ({ path, params, query, preloaded, matches, title }) => path === '/untitled' ? undefined : {
    lang: query.lang ?? 'en',
    links: path === '/users' ? [] : [
      { rel: 'canonical', href: `https://shop.example${path}` },
      ...query.lang ? [{ rel: 'alternate', hreflang: 'en', href: `https://shop.example${path}` }] : []
    ],
    meta: [
      { name: 'description', content: `${title ?? 'none'} ${String(preloaded.name ?? '')} ${params.id ?? ''} ${matches.length}` },
      { property: 'og:url', content: path },
      ...path === '/' ? [{ content: 'nameless' }] : []
    ]
  };

  it('writes the lang, the links and the metas of the first URL, reusing the elements of the head with their keys', async () => {
    document.head.innerHTML = '<meta charset="utf-8"><link rel="icon" href="/favicon.ico"><link rel="Canonical" href="/old" media="print" hreflang="">'
      + '<meta name="Description" content="Old"><meta name="description" content="Second">';
    const canonical = document.head.querySelector('link[rel=Canonical]');
    const description = document.head.querySelector('meta[name=Description]');
    await start('/', withHead(head));

    expect(document.documentElement.lang).toBe('en');
    expect(headHtml()).toBe('<meta charset="utf-8"><link rel="icon" href="/favicon.ico"><link rel="canonical" href="https://shop.example/">'
      + '<meta name="description" content="Home   1"><meta name="description" content="Second">'
      + '<meta property="og:url" content="/"><meta property="" content="nameless">');
    expect(document.head.querySelector('link[rel=canonical]')).toBe(canonical);
    expect(document.head.querySelector('meta[name=description]')).toBe(description);
  });

  it('updates them at each navigation, removing the ones written for the page left and not given again', async () => {
    document.head.innerHTML = '<link rel="icon" href="/favicon.ico">';
    const router = await start('/', withHead(head));
    await router.navigate('/users/7?lang=it');

    expect(document.documentElement.lang).toBe('it');
    expect(headHtml()).toBe('<link rel="icon" href="/favicon.ico"><link rel="canonical" href="https://shop.example/users/7">'
      + '<meta name="description" content="User 7 (7) profile User 7 7 2"><meta property="og:url" content="/users/7">'
      + '<link rel="alternate" href="https://shop.example/users/7" hreflang="en">');

    await router.navigate('/users');
    expect(document.documentElement.lang).toBe('en');
    expect(headHtml()).toBe('<link rel="icon" href="/favicon.ico">'
      + '<meta name="description" content="Users   2"><meta property="og:url" content="/users">');
  });

  it('changes nothing when the head gives undefined, nor an element holding its values', async () => {
    const router = await start('/users/7', withHead(head));
    const description = document.head.querySelector('meta[name=description]')!;
    const written = vi.spyOn(description, 'setAttribute');
    await router.navigate('/users/7?tab=profile');
    expect(written).not.toHaveBeenCalled();

    await router.navigate('/untitled');
    expect(document.head.querySelector('meta[name=description]')).toBe(description);
  });

  it('leaves out what data hold as null, as the server does, removing the ones of the page left', async () => {
    document.head.innerHTML = '<link rel="icon" href="/favicon.ico">';
    const missing = null as unknown as string;
    const router = await start('/', withHead(context => context.path === '/' ? head(context) : {
      lang: missing,
      dir: missing as 'ltr',
      links: [{ rel: 'canonical', href: missing }, { rel: 'icon', href: '/icon.svg', type: missing }],
      meta: [{ name: 'description', content: missing }, { name: missing, property: 'og:title', content: 'New' }]
    }));
    const { lang } = document.documentElement;
    await router.navigate('/users');

    expect(document.documentElement.lang).toBe(lang);
    expect(headHtml()).toBe('<link rel="icon" href="/icon.svg"><meta property="og:title" content="New">');
  });

  it('gives no title for a function giving null', async () => {
    document.title = 'Shop';
    const router = await start('/nameless', withTitle(title => `${title} · Shop`));

    expect(router.title()).toBeUndefined();
    expect(document.title).toBe('Shop');
  });

  it('writes the title and the head to the document in the bundle of a browser, which leaves the page of the server out', async () => {
    flags.server = false;
    try {
      await start('/', withTitle(title => `${title} · Shop`), withHead(() => ({ lang: 'de' })));
      expect(document.documentElement.lang).toBe('de');
      expect(document.title).toMatch(/ · Shop$/);
    } finally {
      flags.server = true;
    }
  });

  it('sets the lang alone when the head gives no links nor metas, passing over a link without rel', async () => {
    document.head.innerHTML = '<link href="/x"><meta name="description" content="Kept">';
    const router = await start('/', withHead(({ path }) => path === '/' ? { lang: 'fr', dir: 'rtl' } : { links: [{ rel: 'canonical', href: path }], meta: [{ property: 'og:url', content: path }] }));
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dir).toBe('rtl');
    expect(headHtml()).toBe('<link href="/x"><meta name="description" content="Kept">');
    await router.navigate('/users');
    expect(document.documentElement.lang).toBe('fr');
    expect(document.documentElement.dir).toBe('rtl');
    expect(headHtml()).toBe('<link href="/x"><meta name="description" content="Kept"><link rel="canonical" href="/users"><meta property="og:url" content="/users">');
  });

  it('writes every attribute given to a link, several links of a relation told apart by their URL', async () => {
    document.head.innerHTML = '<link rel="preload" href="/a.woff2" as="font"><link rel="icon" href="/favicon.ico" sizes="any">';
    const font = document.head.querySelector('link[rel=preload]');
    const router = await start('/', withHead(({ path }) => ({ links: [
      { rel: 'preload', href: '/b.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
      { rel: 'preload', href: '/a.woff2', as: 'font', fetchpriority: 'high' },
      { rel: 'icon', href: `/icons${path === '/' ? '/home' : path}.svg`, type: 'image/svg+xml' }
    ] })));

    expect(headHtml()).toBe('<link rel="preload" href="/a.woff2" as="font" fetchpriority="high"><link rel="icon" href="/icons/home.svg" type="image/svg+xml">'
      + '<link rel="preload" href="/b.woff2" as="font" type="font/woff2" crossorigin="anonymous">');
    expect(document.head.querySelector('link[href="/a.woff2"]')).toBe(font);
    await router.navigate('/users');
    expect(document.head.querySelector('link[rel=icon]')?.getAttribute('href')).toBe('/icons/users.svg');
    expect(document.head.querySelectorAll('link').length).toBe(3);
  });

  it('writes the structured data in a page whose Trusted Types refuse a string as the text of a script', async () => {
    Object.defineProperty(HTMLScriptElement.prototype, 'textContent', {
      configurable: true,
      get(this: HTMLScriptElement) {
        return this.innerHTML;
      },
      set() {
        throw new TypeError("This document requires 'TrustedScript' assignment.");
      }
    });
    try {
      const router = await start('/', withHead(({ path }) => ({ jsonLd: [{ path }] })));
      expect(await router.navigate('/users')).toBe('done');
      expect(document.head.querySelector('script')?.innerHTML).toBe('{"path":"/users"}');
    } finally {
      Reflect.deleteProperty(HTMLScriptElement.prototype, 'textContent');
    }
  });

  it('writes the structured data as JSON-LD scripts, in place of the ones of the document, the server\'s left as they are', async () => {
    const article = { '@context': 'https://schema.org', '@type': 'Article', headline: '</script><b>' };
    document.head.innerHTML = `<script type="text/plain">kept</script><script type="Application/LD+JSON">${JSON.stringify(article).replaceAll('<', '\\u003c')}</script><script type="application/ld+json">{"old":true}</script>`;
    const [, served] = Array.from(document.head.querySelectorAll('script'));
    const text = served.firstChild;
    const router = await start('/', withHead(({ path }) => path === '/users' ? {} : { jsonLd: path === '/' ? [article] : [{ id: 7 }, { id: 8 }] }));

    let scripts = Array.from(document.head.querySelectorAll('script'));
    expect(scripts.map(script => script.getAttribute('type'))).toEqual(['text/plain', 'application/ld+json']);
    expect(scripts[1]).toBe(served);
    expect(served.firstChild).toBe(text);
    expect(JSON.parse(served.textContent)).toEqual(article);
    expect(served.textContent).not.toContain('<');

    await router.navigate('/users/7');
    scripts = Array.from(document.head.querySelectorAll('script'));
    expect(scripts.slice(1).map(script => script.textContent)).toEqual(['{"id":7}', '{"id":8}']);
    // the ones written for the page left go with it, as its links and metas
    await router.navigate('/users');
    expect(document.head.querySelectorAll('script').length).toBe(1);
  });

  it('leaves out the structured data JSON cannot write, and connects a new element once its attributes are written', async () => {
    document.head.innerHTML = '';
    const connected = new Array<string>();
    const append = vi.spyOn(document.head, 'append').mockImplementation(function (this: HTMLHeadElement, ...nodes) {
      // read when it is connected: what a browser starts loading a link with
      connected.push(...nodes.map(node => (node as Element).outerHTML));
      this.appendChild(nodes[0] as Element);
    });
    await start('/', withHead(() => ({
      links: [{ rel: 'preload', href: '/inter.woff2', as: 'font', crossorigin: 'anonymous' }],
      jsonLd: [undefined, { id: 1 }, () => 1]
    })));
    append.mockRestore();

    expect(connected).toEqual([
      '<link rel="preload" href="/inter.woff2" as="font" crossorigin="anonymous">',
      '<script type="application/ld+json">{"id":1}</script>'
    ]);
  });

  it('gives the head the origin and the whole URL of the page, the origin given winning over the document\'s', async () => {
    const seen = new Array<string>();
    const router = await start('/', withHead(({ origin, url }) => (seen.push(`${origin} ${url}`), undefined)));
    await router.navigate('/users/7?tab=a#bio');
    expect(seen).toEqual([`${ORIGIN} ${ORIGIN}/`, `${ORIGIN} ${ORIGIN}/users/7`]);

    disposeProviders(document);
    resetRoot();
    seen.length = 0;
    await start('/users', withHead(({ origin, url }) => (seen.push(`${origin} ${url}`), undefined), { origin: 'https://shop.example/' }));
    expect(seen).toEqual(['https://shop.example https://shop.example/users']);

    // the origin the project declares: over the document's, under the one given to the feature
    site.origin = 'https://site.example';
    try {
      disposeProviders(document);
      resetRoot();
      seen.length = 0;
      await start('/users', withHead(({ origin, url }) => (seen.push(`${origin} ${url}`), undefined)));
      disposeProviders(document);
      resetRoot();
      await start('/users', withHead(({ origin, url }) => (seen.push(`${origin} ${url}`), undefined), { origin: 'https://shop.example' }));
      expect(seen).toEqual(['https://site.example https://site.example/users', 'https://shop.example https://shop.example/users']);
    } finally {
      site.origin = undefined;
    }
  });

  it('gives the head the title of the error page shown, none without one', async () => {
    const router = await start('/', withHead(head));
    await router.navigate('/broken');
    expect(document.head.querySelector('meta[name=description]')?.getAttribute('content')).toBe('none   1');
    await router.navigate('/orders/7');
    expect(document.head.querySelector('meta[name=description]')?.getAttribute('content')).toBe('No order  7 1');
  });

  it('gives the head the error of the error page shown, none for another page', async () => {
    const router = await start('/', withHead(({ error }) => ({ meta: [{ name: 'robots', content: error ? `noindex ${(error as Error).message}` : 'index' }] })));
    expect(document.head.querySelector('meta[name=robots]')?.getAttribute('content')).toBe('index');
    await router.navigate('/broken');
    expect(document.head.querySelector('meta[name=robots]')?.getAttribute('content')).toBe('noindex down');
  });
});
