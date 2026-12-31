// @vitest-environment happy-dom
import { inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Router } from '../../models/router/router.model';
import { startRouter, type RouterHarness } from '../../testing';
import type { GuardResult } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { canGoBack } from '../../utils/history/history.utils';
import { matchedRoutes } from '../../utils/matched-routes/matched-routes.utils';
import { prefetch } from '../../utils/prefetch/prefetch.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { switchBase } from '../../utils/switch-base/switch-base.utils';
import { withErrorComponent } from '../error-component/error-component.feature';
import { withFocus } from '../focus/focus.feature';
import { withGuards } from '../guards/guards.feature';
import { withHead } from '../head/head.feature';
import { withPreloads } from '../preloads/preloads.feature';
import { withBases } from './bases.feature';

const ORIGIN = location.origin;
const BASES = { en: '/en/', it: '/it/', fr: '/fr/' };

class HomePage extends HTMLElement {}
class AboutPage extends HTMLElement {}
class UserPage extends HTMLElement {}
class LazyPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

/**
 * Waits for the promises and the tasks queued to run.
 *
 * @returns A promise fulfilled once they ran.
 */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * The language the application shows, changed as `setLocale` does: once loaded, by the last call only.
 */
let language: string;
let loadings: { readonly key: string; readonly resolve: () => void; readonly reject: (error: unknown) => void }[];
let last: number;
const enter = vi.fn<(key: string, base: string) => void | Promise<void>>();

/**
 * Makes `enter` wait for each language until the test loads it.
 */
function loadByHand(): void {
  enter.mockImplementation(async key => {
    const call = ++last;
    const { promise, resolve, reject } = Promise.withResolvers<void>();
    loadings.push({ key, resolve, reject });
    await promise;
    if (call === last) {
      language = key;
    }
  });
}

/**
 * Starts the application on an URL, in the document of its base.
 *
 * @param url - The URL.
 * @param routes - The routes.
 * @param features - The features besides the bases.
 * @returns The harness.
 */
function start(url = '/en/about', routes: readonly Route[] = ROUTES, ...features: RouterFeature[]): Promise<RouterHarness> {
  return startRouter(routes, { base: '/en/', url, features: [withBases(BASES, enter), ...features] });
}

/**
 * Follows a link, as a click does.
 *
 * @param app - The application.
 * @param url - The path, query and fragment of its `href`.
 * @returns The end of the navigation, whatever it is.
 */
async function follow(app: RouterHarness, url: string): Promise<void> {
  await app.navigation.dispatch(ORIGIN + url, { navigationType: 'push' }).finished!.catch(() => undefined);
  await flush();
}

/**
 * The URLs of the history entries.
 *
 * @param app - The application.
 * @returns Their path, query and fragment.
 */
function entries(app: RouterHarness): string[] {
  return app.navigation.history.map(({ url }) => url.slice(ORIGIN.length));
}

/**
 * Tells what the document, the router and the application agree on.
 *
 * @param app - The application.
 * @returns The URL of the browser, the base of the document, the `href` of the root and the language.
 */
function shown(app: RouterHarness): unknown[] {
  return [app.navigation.currentEntry.url!.slice(ORIGIN.length), document.querySelector('base')!.getAttribute('href'), app.router.href('/'), language];
}

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage, title: 'Home' },
  { path: 'about', component: AboutPage, title: 'About' },
  { path: 'users/:id', component: UserPage },
  { path: 'lazy', load: () => Promise.resolve(LazyPage) }
];

beforeAll(() => {
  loadSignals();
  customElements.define('bases-home-page', HomePage);
  customElements.define('bases-about-page', AboutPage);
  customElements.define('bases-user-page', UserPage);
  customElements.define('bases-lazy-page', LazyPage);
  customElements.define('bases-error-page', ErrorPage);
});

beforeEach(() => {
  language = 'en';
  loadings = [];
  last = 0;
  enter.mockReset().mockImplementation(async key => {
    language = key;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.replaceChildren();
});

describe('withBases()', () => {
  it('starts from the base of the document, entering nothing', async () => {
    using app = await start('/en/users/7?tab=a');
    expect(app.router.url()).toBe('/users/7?tab=a');
    expect(app.page()).toBeInstanceOf(UserPage);
    expect(shown(app)).toEqual(['/en/users/7?tab=a', '/en/', '/en/', 'en']);
    expect(app.router.href('about')).toBe('/en/about');
    await app.navigate('/about');
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);
    expect(enter).not.toHaveBeenCalled();
  });

  it('changes the base in place for a link to the same page under another one, once its variant is entered', async () => {
    loadByHand();
    using app = await start('/en/users/7?tab=a#bio');
    const page = app.page();
    const states = vi.fn();
    const watched = new Signal.Computed(() => states(app.router.path(), app.router.params(), app.router.matches()));
    // a computed nobody watches is evaluated at each read
    new Signal.subtle.Watcher(() => undefined).watch(watched);
    watched.get();
    void app.navigation.dispatch(`${ORIGIN}/it/users/7?tab=a#bio`, { navigationType: 'push' });
    await flush();
    expect(enter.mock.calls).toEqual([['it', '/it/']]);
    expect(app.router.navigating()).toMatchObject({ url: `${ORIGIN}/it/users/7?tab=a#bio`, path: '/users/7' });
    expect(shown(app)).toEqual(['/en/users/7?tab=a#bio', '/en/', '/en/', 'en']);
    loadings[0].resolve();
    await flush();
    expect(shown(app)).toEqual(['/it/users/7?tab=a#bio', '/it/', '/it/', 'it']);
    expect(entries(app)).toEqual(['/en/users/7?tab=a#bio', '/it/users/7?tab=a#bio']);
    expect(document.baseURI).toBe(`${ORIGIN}/it/`);
    expect(app.router.url()).toBe('/users/7?tab=a#bio');
    expect(app.page()).toBe(page);
    expect(app.router.navigating()).toBeNull();
    watched.get();
    expect(states).toHaveBeenCalledOnce();
  });

  it('goes to another page under another base, whatever has no last slash', async () => {
    using app = await start();
    await follow(app, '/it');
    expect(app.router.path()).toBe('/');
    expect(app.page()).toBeInstanceOf(HomePage);
    expect(shown(app)).toEqual(['/it', '/it/', '/it/', 'it']);
    expect(await app.navigate(`${ORIGIN}/fr/lazy`)).toBe('done');
    expect(app.page()).toBeInstanceOf(LazyPage);
    expect(shown(app)).toEqual(['/fr/lazy', '/fr/', '/fr/', 'fr']);
  });

  it('leaves an URL under none of the bases to the browser', async () => {
    using app = await start();
    app.navigation.intercepted = undefined;
    await follow(app, '/english/about');
    await follow(app, '/');
    expect(app.navigation.intercepted).toBeUndefined();
    expect(() => app.router.href('https://example.com/en/')).toThrow('out of the application');
    expect(() => app.router.href('../de/about')).toThrow('out of the application');
    expect(enter).not.toHaveBeenCalled();
  });

  it('gives the longest base to an URL several hold, one of them being the root', async () => {
    using app = await startRouter(ROUTES, { url: '/about', features: [withBases({ en: '/', it: '/it/', ch: '/it/ch/' }, enter)] });
    expect(document.querySelector('base')).toBeNull();
    await follow(app, '/it/ch/about');
    expect(shown(app)).toEqual(['/it/ch/about', '/it/ch/', '/it/ch/', 'ch']);
    await follow(app, '/it/chat');
    expect(app.router.path()).toBe('/chat');
    expect(shown(app)).toEqual(['/it/chat', '/it/', '/it/', 'it']);
    await follow(app, '/users/1');
    expect(shown(app)).toEqual(['/users/1', '/', '/', 'en']);
  });

  it('gives a path of the site for an URL with two slashes after its base', async () => {
    const paths: string[] = [];
    const routes: Route[] = [{ path: '**', component: AboutPage, canActivate: [({ path }) => paths.push(path) > 0] }];
    using app = await startRouter(routes, { url: '/', features: [withGuards(), withBases({ en: '/', it: '/it/' }, enter)] });
    await follow(app, '/it//evil.com/x');
    expect([app.router.path(), app.router.url(), paths.at(-1)]).toEqual(['/evil.com/x', '/evil.com/x', '/evil.com/x']);
  });

  it('runs again the bindings reading an href, and nothing else, when the base changes', async () => {
    using app = await start();
    const runs = vi.fn();
    const link = new Signal.Computed(() => {
      runs();
      return app.router.href('/users/1');
    });
    new Signal.subtle.Watcher(() => undefined).watch(link);
    expect(link.get()).toBe('/en/users/1');
    await app.navigate('/users/2');
    expect(link.get()).toBe('/en/users/1');
    expect(runs).toHaveBeenCalledOnce();
    await switchBase(app.router, 'it');
    expect(link.get()).toBe('/it/users/1');
    expect(app.router.isActive('/users/2')).toBe(true);
    expect(matchedRoutes(app.router).map(({ path }) => path)).toEqual(['/users/2']);
  });

  it('makes an effect asking for a base depend on nothing it reads, a link to another base followed after it', async () => {
    using app = await start();
    const asking = new Signal.Computed(() => switchBase(app.router, 'it'));
    expect(await asking.get()).toBe('done');
    await follow(app, '/en/about');
    void asking.get();
    await flush();
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);
  });

  it('moves back and forward between entries of different bases, prevented or not', async () => {
    using app = await start();
    const page = app.page();
    await switchBase(app.router, 'it');
    expect(canGoBack(app.router)).toBe(true);
    await app.back();
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);
    await app.navigation.traverse(1, true).finished!.catch(() => undefined);
    await flush();
    await flush();
    expect(shown(app)).toEqual(['/it/about', '/it/', '/it/', 'it']);
    expect(app.page()).toBe(page);
    expect(enter.mock.calls.map(([key]) => key)).toEqual(['it', 'en', 'it']);
  });

  it('takes back a move in the history whose variant fails, entering the one shown again', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    using app = await start();
    await switchBase(app.router, 'it');
    const down = new Error('down');
    enter.mockRejectedValueOnce(down);
    await app.back();
    await flush();
    expect(reported).toHaveBeenCalledExactlyOnceWith(down);
    expect(shown(app)).toEqual(['/it/about', '/it/', '/it/', 'it']);
    expect(enter.mock.calls.map(([key]) => key)).toEqual(['it', 'en', 'it']);
  });

  it('keeps the URL, the page and the base when a variant cannot be entered, and tries again', async () => {
    using app = await start('/en/about', ROUTES, withErrorComponent(ErrorPage));
    const page = app.page();
    enter.mockRejectedValueOnce(new Error('down'));
    await expect(switchBase(app.router, 'it')).rejects.toThrow('down');
    await flush();
    enter.mockImplementationOnce(() => {
      throw new Error('broken');
    });
    await expect(switchBase(app.router, 'it')).rejects.toThrow('broken');
    await flush();
    expect(app.page()).toBe(page);
    expect(entries(app)).toEqual(['/en/about']);
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);
    expect(await switchBase(app.router, 'it')).toBe('done');
    expect(shown(app)).toEqual(['/it/about', '/it/', '/it/', 'it']);
    expect(enter.mock.calls.map(([key]) => key)).toEqual(['it', 'en', 'it', 'en', 'it']);
  });

  it('reports the variant shown that cannot be entered again', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    using app = await start();
    enter.mockRejectedValue(new Error('down'));
    await expect(switchBase(app.router, 'it')).rejects.toThrow('down');
    await flush();
    expect(reported).toHaveBeenCalledOnce();
  });

  it('enters again the variant shown when a navigation refused or cancelled had entered another', async () => {
    loadByHand();
    const answer = Promise.withResolvers<GuardResult>();
    using app = await start('/en/about', [...ROUTES, { path: 'later', component: UserPage, canActivate: [() => answer.promise] }]);
    const switched = switchBase(app.router, 'it');
    loadings[0].resolve();
    await Promise.resolve();
    // the guards of the page asked meanwhile refuse it
    const refused = app.router.navigate('/later');
    expect(await switched).toBe('cancelled');
    answer.resolve(false);
    expect(await refused).toBe('blocked');
    await flush();
    expect(enter.mock.calls.map(([key]) => key)).toEqual(['it', 'en']);
    loadings[1].resolve();
    await flush();
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);

    const cancelled = switchBase(app.router, 'fr');
    expect(app.router.cancel()).toBe(true);
    expect(await cancelled).toBe('cancelled');
    await flush();
    loadings[2].resolve();
    loadings[3].resolve();
    await flush();
    expect(loadings.map(({ key }) => key)).toEqual(['it', 'en', 'fr', 'en']);
    expect(shown(app)).toEqual(['/en/about', '/en/', '/en/', 'en']);
  });

  it('enters again the variant shown for a page asked while another was loading', async () => {
    loadByHand();
    using app = await start();
    const switched = switchBase(app.router, 'it');
    const navigated = app.router.navigate('/users/1');
    expect(await switched).toBe('cancelled');
    expect(loadings.map(({ key }) => key)).toEqual(['it', 'en']);
    loadings[1].resolve();
    expect(await navigated).toBe('done');
    // over too late: it neither wins nor counts, whatever it ends with
    loadings[0].reject(new Error('late'));
    await flush();
    expect(shown(app)).toEqual(['/en/users/1', '/en/', '/en/', 'en']);
    expect(enter).toHaveBeenCalledTimes(2);
  });

  it('enters nothing for a navigation superseded while its guards ran, nor once disposed', async () => {
    const answer = Promise.withResolvers<GuardResult>();
    const routes: Route[] = [...ROUTES, { path: 'later', component: UserPage, canActivate: [() => answer.promise] }];
    const app = await start('/en/about', routes);
    void follow(app, '/it/later');
    await app.navigate('/users/1');
    answer.resolve(true);
    await flush();
    expect(enter).not.toHaveBeenCalled();
    loadByHand();
    const switched = switchBase(app.router, 'it');
    app[Symbol.dispose]();
    expect(await switched).toBe('cancelled');
    await flush();
    expect(enter).toHaveBeenCalledOnce();
  });

  it('enters nothing for a page a guard refuses, and keeps a redirect under the base asked for', async () => {
    const urls: string[] = [];
    using app = await start('/en/about', [
      ...ROUTES,
      { path: 'closed', component: UserPage, canActivate: [() => false] },
      { path: 'old', redirectTo: '/users/1' },
      { path: 'private/:id', component: UserPage, canActivate: [({ url }) => (urls.push(url, app.router.href('/')), '../about?denied')] },
      { path: 'left', component: UserPage, canActivate: [() => ({ url: 'https://example.com/' })] }
    ], withGuards());
    await follow(app, '/it/closed');
    expect(enter).not.toHaveBeenCalled();
    await follow(app, '/it/old?x=1');
    expect(entries(app)).toEqual(['/en/about', '/it/users/1?x=1']);
    expect(shown(app)).toEqual(['/it/users/1?x=1', '/it/', '/it/', 'it']);
    await follow(app, '/fr/private/3');
    expect(urls).toEqual(['/private/3', '/it/']);
    expect(shown(app)).toEqual(['/fr/about?denied=', '/fr/', '/fr/', 'fr']);
    expect(enter.mock.calls.map(([key]) => key)).toEqual(['it', 'fr']);

    const assign = vi.fn();
    vi.stubGlobal('location', { href: `${ORIGIN}/fr/about`, assign });
    await follow(app, '/en/left');
    expect(assign).toHaveBeenCalledExactlyOnceWith('https://example.com/');
    expect(enter).toHaveBeenCalledTimes(2);
  });

  it('guards nor preloads the page again when only the base changes, unless forced', async () => {
    const guard = vi.fn(() => true);
    const user = vi.fn(({ params }: { readonly params: Readonly<Record<string, string>> }) => params.id);
    using app = await start('/en/users/1', [{ path: 'users/:id', component: UserPage, canActivate: [guard], preload: { user } }], withPreloads());
    const page = app.page();
    await app.router.navigate(`${ORIGIN}/it/users/1`);
    expect([guard.mock.calls.length, user.mock.calls.length]).toEqual([1, 1]);
    expect(app.router.preloaded()).toEqual({ user: '1' });
    await app.navigate(`${ORIGIN}/en/users/1`, { force: true });
    expect([guard.mock.calls.length, user.mock.calls.length]).toEqual([2, 2]);
    expect(app.page()).not.toBe(page);
    expect(shown(app)).toEqual(['/en/users/1', '/en/', '/en/', 'en']);
  });

  it('shows the error page of a route failing under the base asked for', async () => {
    using app = await start('/en/about', [...ROUTES, { path: 'broken', component: UserPage, preload: { user: () => Promise.reject(new Error('down')) } }], withPreloads(), withErrorComponent(ErrorPage));
    await follow(app, '/it/broken');
    await app.settled();
    expect(app.page()).toBeInstanceOf(ErrorPage);
    expect(shown(app)).toEqual(['/it/broken', '/it/', '/it/', 'it']);
  });

  it('writes the head and prefetches with the base of each URL', async () => {
    const load = vi.fn(() => Promise.resolve(LazyPage));
    using app = await start('/en/about', [...ROUTES, { path: 'other', load }], withHead(({ url, origin, path }) => ({
      links: [{ rel: 'canonical', href: url }, { rel: 'alternate', hreflang: 'fr', href: `${origin}/fr${path}` }]
    })));
    const links = () => Array.from(document.head.querySelectorAll('link'), link => link.getAttribute('href'));
    expect(links()).toEqual([`${ORIGIN}/en/about`, `${ORIGIN}/fr/about`]);
    await switchBase(app.router, 'it');
    expect(links()).toEqual([`${ORIGIN}/it/about`, `${ORIGIN}/fr/about`]);
    await prefetch(app.router, new URL(`${ORIGIN}/fr/other`));
    expect(load).toHaveBeenCalledOnce();
  });

  it('leaves the focus where it is when only the base changes, or the query with it', async () => {
    using app = await start('/en/about', ROUTES, withFocus());
    await follow(app, '/it/about');
    expect(app.navigation.intercepted).toMatchObject({ focusReset: 'manual', scroll: 'manual' });
    await follow(app, '/en/about?x=1');
    expect(app.navigation.intercepted!.focusReset).toBe('manual');
    await follow(app, '/it/users/1');
    expect(app.navigation.intercepted!.focusReset).toBe('manual');
  });

  it('works without enter, at once', async () => {
    using app = await startRouter(ROUTES, { base: '/en/', features: [withBases(BASES)] });
    void app.navigation.dispatch(`${ORIGIN}/it/about`, { navigationType: 'push' });
    // never prevented
    expect(app.navigation.currentEntry.url).toBe(`${ORIGIN}/it/about`);
    await app.settled();
    expect(document.querySelector('base')!.getAttribute('href')).toBe('/it/');
    expect(app.page()).toBeInstanceOf(AboutPage);
  });

  it('describes the page in a browser without the Navigation API, under the base of its URL', async () => {
    const base = document.head.appendChild(document.createElement('base'));
    base.setAttribute('href', '/en/');
    vi.stubGlobal('location', { href: `${ORIGIN}/it/about?x=1` });
    await expect(async () => provideRoot(provideRouter(ROUTES, withBases(BASES, enter)))).rejects.toThrow('needs the Navigation API');
    const router = inject(document, Router);
    expect(router.url()).toBe('/about?x=1');
    expect(router.href('/')).toBe('/it/');
    expect(enter).not.toHaveBeenCalled();
    resetRoot();
  });

  describe('the first URL', () => {
    it('is entered under its own base when its document has another', async () => {
      using app = await start('/it/about');
      expect(enter.mock.calls).toEqual([['it', '/it/']]);
      expect(app.router.path()).toBe('/about');
      expect(app.page()).toBeInstanceOf(AboutPage);
      expect(shown(app)).toEqual(['/it/about', '/it/', '/it/', 'it']);
    });

    it('rejects the start when its variant cannot be entered', async () => {
      enter.mockRejectedValueOnce(new Error('down'));
      await expect(start('/it/about')).rejects.toThrow('down');
      await flush();
      expect(enter).toHaveBeenCalledOnce();
    });

    it('shows nothing under none of the bases, the application starting at its first link', async () => {
      const starting = start('/about?x=1');
      // a shell shown before the first page is
      expect(inject(document, Router).href('?y=2')).toBe('/about?y=2');
      using app = await starting;
      expect(app.page()).toBeUndefined();
      await follow(app, '/it/about');
      expect(app.page()).toBeInstanceOf(AboutPage);
      expect(shown(app)).toEqual(['/it/about', '/it/', '/it/', 'it']);
    });

    it('reuses what the server preloaded for it', async () => {
      const preload = vi.fn(() => 'browser');
      const script = document.body.appendChild(document.createElement('script'));
      script.type = 'application/json';
      script.setAttribute('data-xd-state', '');
      script.textContent = JSON.stringify({ 'xaendar.router': { base: '/en/', path: '/users/1', search: '', records: [0], preloads: [{ user: 'server' }] } });
      using app = await start('/en/users/1', [{ path: 'users/:id', component: UserPage, preload: { user: preload } }], withPreloads());
      script.remove();
      expect(app.page()).toBeInstanceOf(UserPage);
      expect(app.router.preloaded()).toEqual({ user: 'server' });
      expect(enter).not.toHaveBeenCalled();
      expect(await switchBase(app.router, 'it')).toBe('done');
      expect(preload).not.toHaveBeenCalled();
    });

    it('keeps the base of a document of none of them, the others left to the browser', async () => {
      using app = await startRouter(ROUTES, { base: '/app/', url: '/app/about', features: [withBases(BASES, enter)] });
      expect(app.router.path()).toBe('/about');
      app.navigation.intercepted = undefined;
      await follow(app, '/it/about');
      expect(app.navigation.intercepted).toBeUndefined();
      expect(app.router.href('/users/1')).toBe('/app/users/1');
      expect(enter).not.toHaveBeenCalled();
    });
  });
});
