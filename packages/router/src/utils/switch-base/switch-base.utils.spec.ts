// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { withBases } from '../../features/bases/bases.feature';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { Router } from '../../models/router/router.model';
import { installFakeNavigation, startRouter, type RouterHarness } from '../../testing';
import type { GuardResult } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../provide-router/provide-router.utils';
import { switchBase } from './switch-base.utils';

const ORIGIN = location.origin;

class Page extends HTMLElement {}
class ErrorPage extends HTMLElement {}

const routes: Route[] = [{ path: '', component: Page }, { path: 'about', component: Page }];
let loadings: { readonly key: string; readonly resolve: () => void }[];

/**
 * Enters a variant once the test loads it.
 */
function enter(key: string): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  loadings.push({ key, resolve });
  return promise;
}

/**
 * Starts the application under the base of the English pages.
 *
 * @param url - The first URL.
 * @param bases - Its feature.
 * @returns The harness.
 */
function start(url: string, bases = withBases({ en: '/en/', it: '/it/', fr: '/fr/' })): Promise<RouterHarness> {
  return startRouter(routes, { base: '/en/', url, state: { step: 1 }, features: [bases] });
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

beforeAll(() => {
  loadSignals();
  customElements.define('switch-page', Page);
  customElements.define('switch-error-page', ErrorPage);
});

beforeEach(() => {
  loadings = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('switchBase()', () => {
  it('shows the same page under another base, its query, fragment, data and scroll kept', async () => {
    using app = await start('/en/about?tab=a&tab=b#team');
    const page = app.page();
    expect(await switchBase(app.router, 'it')).toBe('done');
    expect(entries(app)).toEqual(['/en/about?tab=a&tab=b#team', '/it/about?tab=a&tab=b#team']);
    expect(app.router.data()).toEqual({ step: 1 });
    expect(app.page()).toBe(page);
    expect(app.navigation.scrolls).toEqual([]);
    expect(await switchBase(app.router, 'fr', { replace: true })).toBe('done');
    expect(entries(app)).toEqual(['/en/about?tab=a&tab=b#team', '/fr/about?tab=a&tab=b#team']);
    expect(await switchBase(app.router, 'fr')).toBe('same-url');
  });

  it('starts from the base without its last slash, and from an error page', async () => {
    using app = await startRouter([...routes, { path: 'broken', component: Page, canActivate: [() => {
      throw new Error('down');
    }] }], { base: '/en/', url: '/en', features: [withBases({ en: '/en/', it: '/it/' }), withErrorComponent(ErrorPage)] });
    await switchBase(app.router, 'it');
    expect(entries(app)).toEqual(['/en', '/it/']);
    await app.navigate('/broken');
    expect(await switchBase(app.router, 'en')).toBe('error');
    expect(app.router.href('/')).toBe('/en/');
  });

  it('shows the last base asked for, whatever loads first', async () => {
    using app = await start('/en/about', withBases({ en: '/en/', it: '/it/', fr: '/fr/' }, enter));
    const first = switchBase(app.router, 'it');
    const second = switchBase(app.router, 'fr');
    const third = switchBase(app.router, 'fr');
    expect(loadings.map(({ key }) => key)).toEqual(['it', 'fr']);
    loadings[1].resolve();
    loadings[0].resolve();
    expect(await Promise.all([first, second, third])).toEqual(['cancelled', 'cancelled', 'done']);
    expect(entries(app)).toEqual(['/en/about', '/fr/about']);
  });

  it('cancels a switch in progress when asked for the base shown, and no other navigation', async () => {
    const answer = Promise.withResolvers<GuardResult>();
    using app = await startRouter([...routes, { path: 'later', component: Page, canActivate: [() => answer.promise] }], { base: '/en/', features: [withBases({ en: '/en/', it: '/it/' }, enter)] });
    const switched = switchBase(app.router, 'it');
    expect(await switchBase(app.router, 'en')).toBe('same-url');
    expect(await switched).toBe('cancelled');
    await app.settled();
    expect(loadings.map(({ key }) => key)).toEqual(['it', 'en']);

    const navigated = app.router.navigate('/later');
    expect(await switchBase(app.router, 'en')).toBe('same-url');
    loadings[1].resolve();
    answer.resolve(true);
    expect(await navigated).toBe('done');
    expect(entries(app)).toEqual(['/en/', '/en/later']);
  });

  it('keeps the query a navigation in progress on the same path changes, not the path of another one', async () => {
    const values = [1, new Promise(() => undefined), 2];
    using app = await startRouter([...routes, { path: 'later', load: () => new Promise<never>(() => undefined) }, { path: 'list', component: Page, preload: { list: () => values.shift() }, preloadOn: ['q'] }], { base: '/en/', url: '/en/list?size=42', features: [withPreloads(), withBases({ en: '/en/', it: '/it/', fr: '/fr/' })] });
    const filtered = app.router.navigate('?', { query: { q: 'shoes' }, queryHandling: 'merge' });
    expect(await switchBase(app.router, 'it')).toBe('done');
    expect(await filtered).toBe('cancelled');
    expect(entries(app)).toEqual(['/en/list?size=42', '/it/list?size=42&q=shoes']);
    expect(app.router.preloaded()).toEqual({ list: 2 });

    const left = app.router.navigate('/later');
    expect(await switchBase(app.router, 'fr')).toBe('done');
    expect(await left).toBe('cancelled');
    expect(app.router.url()).toBe('/list?size=42&q=shoes');
  });

  it('switches the page still loading, the first one', async () => {
    const { promise, resolve } = Promise.withResolvers<CustomElementConstructor>();
    let switched: Promise<unknown> | undefined;
    using app = await startRouter([{ path: 'lazy', load: () => promise, canActivate: [({ inject, navigationType }) => {
      if (navigationType === 'initial') {
        // a menu out of the outlet, there before the first page
        setTimeout(() => {
          switched = switchBase(inject(Router), 'it');
          resolve(Page);
        });
      }

      return true;
    }] }], { base: '/en/', url: '/en/lazy?x=1', features: [withBases({ en: '/en/', it: '/it/' })] });
    expect(await switched).toBe('done');
    await app.settled();
    expect(entries(app)).toEqual(['/en/lazy?x=1', '/it/lazy?x=1']);
    expect(app.router.href('/')).toBe('/it/');
  });

  it('asks for the first page again under another base once it failed', async () => {
    const load = vi.fn<() => Promise<CustomElementConstructor>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Page);
    using navigation = installFakeNavigation(`${ORIGIN}/en/lazy?x=1`);
    const base = document.createElement('base');
    base.href = '/en/';
    document.head.append(base);
    onTestFinished(() => {
      base.remove();
      disposeProviders(document);
      resetRoot();
    });
    await expect(provideRoot(provideRouter([{ path: 'lazy', load }], withBases({ en: '/en/', it: '/it/' })))).rejects.toThrow('offline');
    const router = inject(document, Router);
    const switched = switchBase(router, 'it');
    expect(router.navigating()?.url).toBe(`${ORIGIN}/it/lazy?x=1`);
    expect(await switched).toBe('done');
    expect(navigation.currentEntry?.url).toBe(`${ORIGIN}/it/lazy?x=1`);
    expect(router.href('/')).toBe('/it/');
  });

  it('goes back to the base of the page still loading, the first one', async () => {
    const { promise, resolve } = Promise.withResolvers<CustomElementConstructor>();
    let switched: Promise<unknown>[] = [];
    using app = await startRouter([{ path: 'lazy', load: () => promise, canActivate: [({ inject, navigationType }) => {
      if (navigationType === 'initial') {
        setTimeout(() => {
          const router = inject(Router);
          switched = [switchBase(router, 'it'), switchBase(router, 'en')];
          resolve(Page);
          // the router starts on the page of the last one, once entered
          setTimeout(() => loadings.forEach(loading => loading.resolve()));
        });
      }

      return true;
    }] }], { base: '/en/', url: '/en/lazy?x=1', features: [withBases({ en: '/en/', it: '/it/' }, enter)] });
    expect(await Promise.all(switched)).toEqual(['cancelled', 'done']);
    await app.settled();
    expect(entries(app)).toEqual(['/en/lazy?x=1']);
    expect(app.router.url()).toBe('/lazy?x=1');
    expect(app.router.href('/')).toBe('/en/');
  });

  it('loads the document of another base from a page of none of them', async () => {
    const assign = vi.fn();
    const replace = vi.fn();
    using app = await startRouter(routes, { base: '/app/', url: '/app/about?x=1', features: [withBases({ en: '/en/', it: '/it/' })] });
    vi.stubGlobal('location', { href: `${ORIGIN}/app/about?x=1`, assign, replace });
    expect(await switchBase(app.router, 'it')).toBe('cancelled');
    expect(assign).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/it/about?x=1`);
    await switchBase(app.router, 'en', { replace: true });
    expect(replace).toHaveBeenCalledExactlyOnceWith(`${ORIGIN}/en/about?x=1`);
  });

  it('starts from the root of the application for a document out of every base', async () => {
    using app = await start('/about?x=1');
    expect(app.page()).toBeUndefined();
    expect(await switchBase(app.router, 'it')).toBe('done');
    expect(entries(app)).toEqual(['/about?x=1', '/it/?x=1']);
  });

  it('refuses a key of no base, a name of Object.prototype included, and a router without the feature', async () => {
    using app = await start('/en/about');
    expect(() => switchBase(app.router, 'constructor')).toThrow(new TypeError('@xaendar/router: switchBase() is given "constructor", which is no key of the bases of withBases()'));
    app[Symbol.dispose]();
    expect(() => switchBase(app.router, 'it')).toThrow('The router navigates once started');
    using plain = await startRouter(routes);
    expect(() => switchBase(plain.router, 'en')).toThrow(TypeError);
  });
});
