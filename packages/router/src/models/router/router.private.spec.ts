// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { withPreloadCache } from '../../features/preload-cache/preload-cache.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { withServerPaths } from '../../features/server-paths/server-paths.feature';
import { withViewTransitions } from '../../features/view-transitions/view-transitions.feature';
import { FakeNavigation, type FakeNavigateInit } from '../../testing';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { back, canGoBack } from '../../utils/history/history.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { queryParam } from '../../utils/query-param/query-param.utils';
import { trailOf } from '../../utils/trail/trail.utils';
import { Router } from './router.model';

const ORIGIN = location.origin;

/**
 * Moves the document to an URL, as the address bar shows it.
 *
 * @param url - The URL.
 */
function show(url: string): void {
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(url);
}

/**
 * The Navigation API of a private window of Safari 26: it makes the navigations inside the document without following
 * them. The current entry stays the one the document loaded with, the only one it knows, and the promises of a
 * `navigate` never fulfil, `navigatesuccess` alone telling its end.
 */
class PrivateNavigation extends FakeNavigation {
  /**
   * The entry the document loaded with.
   */
  private readonly _loaded = super.currentEntry;

  constructor(url: string) {
    super(url);
    this.addEventListener('navigate', event => {
      const { destination } = event as unknown as { destination: { key: string; id: string; index: number } };
      if (destination.key !== this._loaded.key) {
        Object.assign(destination, { key: '', id: '', index: -1 });
      }
    });
  }

  public override get currentEntry(): NavigationHistoryEntry {
    return this._loaded;
  }

  public override entries(): NavigationHistoryEntry[] {
    return [this._loaded];
  }

  public override dispatch(url: string, init: FakeNavigateInit): NavigationResult {
    const { committed, finished } = super.dispatch(url, init);
    show(this.history[this.index].url);
    /**
     * Gives a promise only rejected as another one is.
     */
    const unfulfilled = (promise: Promise<NavigationHistoryEntry>): Promise<NavigationHistoryEntry> => {
      const never = promise.then(() => new Promise<NavigationHistoryEntry>(() => {}));
      never.catch(() => undefined);
      return never;
    };
    return { committed: unfulfilled(committed!), finished: unfulfilled(finished!) };
  }
}

class Page extends HTMLElement {}
class LazyPage extends HTMLElement {}

let navigation: PrivateNavigation;
/**
 * What the guard of the form answers.
 */
let leaves: boolean | Promise<boolean>;

const ROUTES: readonly Route[] = [
  { path: '', component: Page },
  { path: 'a', component: Page },
  { path: 'b', component: Page },
  { path: 'lazy', load: () => new Promise(resolve => setTimeout(resolve, 5, LazyPage)) },
  { path: 'broken', load: () => Promise.reject(new Error('no such file')) }
];

const GUARDED: readonly Route[] = [
  ...ROUTES,
  { path: 'form', component: Page, canDeactivate: [() => Promise.resolve(leaves)] },
  { path: 'refused', component: Page, canActivate: [() => Promise.resolve(false)] },
  { path: 'moved', component: Page, canActivate: [() => Promise.resolve('/b')] },
  { path: 'allowed', component: Page, canActivate: [() => Promise.resolve(true)] }
];

/**
 * Starts a router in a private window.
 *
 * @param routes - The routes.
 * @param path - The path of the first URL.
 * @param features - The features.
 * @returns The router.
 */
async function start(routes: readonly Route[], path = '/', ...features: RouterFeature[]): Promise<Router> {
  show(ORIGIN + path);
  navigation = new PrivateNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes, ...features));
  return inject(document, Router);
}

/**
 * The paths of the history, the current one marked.
 *
 * @returns The paths.
 */
function entries(): string[] {
  return navigation.history.map(({ url }, index) => (index === navigation.index ? '> ' : '') + url.slice(ORIGIN.length));
}

/**
 * Waits for the promises and the tasks queued to run, and the ones they queue: a move refused takes one for the move,
 * one to be guarded and one to be taken back.
 *
 * @returns A promise fulfilled once they ran.
 */
async function flush(): Promise<void> {
  for (let task = 0; task < 10; task++) {
    await new Promise(resolve => setTimeout(resolve));
  }
}

beforeAll(() => {
  loadSignals();
  customElements.define('private-page', Page);
  customElements.define('private-lazy-page', LazyPage);
});

beforeEach(() => {
  leaves = true;
  vi.spyOn(history, 'go').mockImplementation(delta => void setTimeout(() => navigation.traverse(navigation.index + delta!)));
  vi.spyOn(history, 'back').mockImplementation(() => void setTimeout(() => navigation.traverse(navigation.index - 1)));
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.restoreAllMocks();
  show(`${ORIGIN}/`);
});

describe('Router in a private window of Safari 26', () => {
  it('ends the navigations it is asked for, scrolling as elsewhere', async () => {
    const router = await start(ROUTES);
    expect(await router.navigate('/a')).toBe('done');
    const lazy = router.navigate('/lazy');
    expect(await router.navigate('/b')).toBe('done');
    expect(await lazy).toBe('cancelled');
    await flush();
    expect(navigation.scrolls).toEqual([`${ORIGIN}/a`, `${ORIGIN}/b`]);
    expect(entries()).toEqual(['/', '/a', '/lazy', '> /b']);
    expect(router.navigating()).toBeNull();
  });

  it('never ends one the server answers, a file downloaded, with the next one', async () => {
    const router = await start(ROUTES, '/', withServerPaths('report'));
    const report = router.navigate('/report');
    await flush();
    expect(await router.navigate('/a')).toBe('done');
    expect(await Promise.race([report, flush().then(() => 'pending')])).toBe('pending');
  });

  it('gives the URL of the page shown to the entry of a lazy one a file stops, its history followed', async () => {
    vi.spyOn(history, 'replaceState').mockImplementation((_state, _title, url) => void navigation.dispatch(String(url), { navigationType: 'replace' }));
    const router = await start(ROUTES, '/', withServerPaths('report'));
    await router.navigate('/a', { data: 'a' });
    const lazy = router.navigate('/lazy');
    await Promise.resolve();
    const { index } = navigation;
    const kept = [...navigation.history];
    navigation.dispatch(`${ORIGIN}/report`, { navigationType: 'push' });
    navigation.history.splice(0, Infinity, ...kept);
    navigation.index = index;
    show(`${ORIGIN}/lazy`);
    expect(await lazy).toBe('cancelled');
    await flush();
    expect(entries()).toEqual(['/', '/a', '> /a']);
    expect(trailOf(navigation as unknown as Navigation, router['_untracked']).urls).toEqual(['/', '/a', '/a'].map(path => ORIGIN + path));
  });

  it('ends the navigations its guards let go, refuse or redirect', async () => {
    const router = await start(GUARDED, '/', withGuards());
    expect(await router.navigate('/allowed')).toBe('done');
    expect(await router.navigate('/refused')).toBe('blocked');
    expect(await router.navigate('/moved')).toBe('redirected');
    expect(entries()).toEqual(['/', '/allowed', '> /b']);
  });

  it('shows the page a first URL redirects to', async () => {
    const router = await start(GUARDED, '/moved', withGuards());
    expect(router.path()).toBe('/b');
    expect(entries()).toEqual(['> /b']);
  });

  it('takes the URL back to the page shown when the one asked for fails', async () => {
    const router = await start(ROUTES);
    await router.navigate('/a');
    await expect(router.navigate('/broken')).rejects.toThrow('no such file');
    await flush();
    expect(entries()).toEqual(['/', '/a', '> /a']);
    expect(router.path()).toBe('/a');
    back(router);
    await flush();
    expect(router.path()).toBe('/a');
    expect(canGoBack(router)).toBe(true);
  });

  it('knows the page before the one shown, and goes back to it', async () => {
    const router = await start(ROUTES);
    expect(canGoBack(router)).toBe(false);
    await router.navigate('/a');
    await router.navigate('/lazy');
    await router.navigate('/b', { replace: true });
    expect(canGoBack(router)).toBe(true);
    expect(back(router)).toBe(true);
    await flush();
    expect(router.path()).toBe('/a');
    expect(back(router)).toBe(true);
    await flush();
    expect(router.path()).toBe('/');
    expect(canGoBack(router)).toBe(false);
    navigation.traverse(2);
    await flush();
    expect(router.path()).toBe('/b');
    expect(canGoBack(router)).toBe(true);
    expect(entries()).toEqual(['/', '/a', '> /b']);
  });

  it('counts the entry a script makes for the page shown, writing no data on the one the browser knows', async () => {
    const router = await start(ROUTES);
    await router.navigate('/a', { data: 1 });
    navigation.dispatch(`${ORIGIN}/a`, { navigationType: 'push', sameDocument: true });
    await flush();
    expect(entries()).toEqual(['/', '/a', '> /a']);
    expect(navigation.history[2].state).toBeUndefined();
    expect(router.data()).toBe(1);
    await expect(router.navigate('/broken')).rejects.toThrow('no such file');
    await flush();
    expect(router.path()).toBe('/a');
    expect(navigation.history[navigation.index].url).toBe(`${ORIGIN}/a`);
  });

  it('stays on the page a guard keeps, its entry and the one before it kept', async () => {
    const router = await start(GUARDED, '/a', withGuards());
    await router.navigate('/form');
    leaves = false;
    back(router);
    await flush();
    expect(router.path()).toBe('/form');
    expect(entries()).toEqual(['/a', '> /form']);
    expect(navigation.intercepted).toEqual({ focusReset: 'manual', scroll: 'manual' });
    expect(router.navigating()).toBeNull();

    leaves = new Promise(() => {});
    back(router);
    await flush();
    expect(entries()).toEqual(['> /a', '/form']);
    expect(router.cancel()).toBe(true);
    await flush();
    expect(entries()).toEqual(['/a', '> /form']);

    leaves = true;
    back(router);
    await flush();
    expect(router.path()).toBe('/a');
    expect(entries()).toEqual(['> /a', '/form']);
  });

  it('replaces the entry of a navigation failed when the page shown has no other one', async () => {
    const router = await start(GUARDED, '/', withGuards());
    await router.navigate('/a');
    await expect(router.navigate('/broken', { replace: true })).rejects.toThrow('no such file');
    await flush();
    expect(entries()).toEqual(['/', '> /a']);
  });

  it('writes a parameter of the query as often as elsewhere', async () => {
    const router = await start(ROUTES, '/a');
    const price = queryParam(router, 'price');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      expect(await price.set('1')).toBe('done');
      const waiting = price.set('2');
      await vi.advanceTimersByTimeAsync(60);
      expect(entries()).toEqual(['> /a?price=2']);
      expect(await waiting).toBe('done');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps no value preloaded: a page never shows the ones of another', async () => {
    const preload = vi.fn(({ params }: { params: Readonly<Record<string, string>> }) => params['id']);
    const router = await start([{ path: 'items/:id', component: Page, preloadKeep: true, preload: { id: preload } }], '/items/1', withPreloads(), withPreloadCache());
    await router.navigate('/items/2');
    await router.navigate('/items/3');
    for (const id of ['2', '1']) {
      back(router);
      await flush();
      expect(router.preloaded()).toEqual({ id });
    }

    expect(preload).toHaveBeenCalledTimes(5);
  });

  it('tells a move back from a move forward to the view transitions', async () => {
    const types: string[][] = [];
    vi.stubGlobal('ViewTransition', Object.assign(function ViewTransition() {}, { prototype: { types: null } }));
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: (given: { update(): Promise<void>; types: string[] }) => {
        types.push(given.types);
        const updateCallbackDone = given.update();
        return { updateCallbackDone, ready: updateCallbackDone, finished: updateCallbackDone };
      }
    });
    try {
      const router = await start(ROUTES, '/', withViewTransitions());
      await router.navigate('/a');
      await router.navigate('/b');
      types.length = 0;
      for (const index of [1, 0, 1, 2]) {
        navigation.traverse(index);
        await flush();
      }

      expect(types.map(([, direction]) => direction)).toEqual(['xd-back', 'xd-back', 'xd-forward', 'xd-forward']);

      // a page from before the document was loaded again, which it does not know
      types.length = 0;
      navigation.history[1].url = `${ORIGIN}/a?old`;
      navigation.traverse(1);
      await flush();
      expect(types).toEqual([['xd-traverse', 'xd-back']]);
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
      vi.unstubAllGlobals();
    }
  });
});
