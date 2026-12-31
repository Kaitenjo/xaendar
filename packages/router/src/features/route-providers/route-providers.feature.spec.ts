// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, type RouterOutlet } from '../../elements/router-outlet/router-outlet.element';
import { Router } from '../../models/router/router.model';
import { FakeNavigation, startRouter, type RouterHarness } from '../../testing';
import type { GuardInject } from '../../types/guard.type';
import type { Route } from '../../types/route.type';
import { dropKeptPages } from '../../utils/drop-kept-pages/drop-kept-pages.utils';
import { prefetch } from '../../utils/prefetch/prefetch.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { withBases } from '../bases/bases.feature';
import { withKeepAlive } from '../keep-alive/keep-alive.feature';
import { withPreloadCache } from '../preload-cache/preload-cache.feature';
import { withPreloads } from '../preloads/preloads.feature';
import { withViewTransitions } from '../view-transitions/view-transitions.feature';
import { withRouteProviders } from './route-providers.feature';

let created = 0;

/**
 * A value of a route, telling when it is disposed of.
 */
class Store {
  public readonly id = ++created;
  public disposed = false;

  public [Symbol.dispose](): void {
    this.disposed = true;
  }
}

/**
 * Another value, for the routes above.
 */
class ParentStore extends Store {}

/**
 * What the pages read while connected and when removed.
 */
const seen: { connected: (Store | undefined)[]; removed: { store: Store | undefined; disposed: boolean | undefined }[] } = { connected: [], removed: [] };

/**
 * A page reading the store of its route when connected and when removed, as a component destroyed does.
 */
class StorePage extends HTMLElement {
  public store: Store | undefined;

  public connectedCallback(): void {
    this.store = inject(this, Store, { optional: true });
    seen.connected.push(this.store);
  }

  public disconnectedCallback(): void {
    // as the `onDestroy` of a component reading what it injected
    seen.removed.push({ store: this.store, disposed: this.store?.disposed });
  }
}

/**
 * A page holding an outlet, for the routes nested in it.
 */
class LayoutPage extends HTMLElement {
  public connectedCallback(): void {
    if (!this.firstChild) {
      this.append(document.createElement(ROUTER_OUTLET_TAG));
    }
  }
}

/**
 * A page the server rendered, reading the store of its route once its hydration starts.
 */
class HydratedPage extends HTMLElement {
  public store: Store | undefined;

  public [Symbol.for('xaendar.hydrate')](): void {
    this.store = inject(this, Store);
  }
}

class OtherPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

let app: RouterHarness | undefined;

/**
 * Starts the router with the providers of the routes.
 *
 * @param routes - The routes.
 * @param url - The URL shown first.
 * @param guards - Whether the guards and the preloads run.
 * @returns The harness.
 */
async function start(routes: readonly Route[], url = '/', guards = true): Promise<RouterHarness> {
  app = await startRouter(routes, { url, features: guards ? [withPreloads(), withRouteProviders()] : [withRouteProviders()] });
  return app;
}

/**
 * Waits for the outlets, then for the injectors left to be disposed of.
 */
async function pruned(): Promise<void> {
  await app!.settled();
  await Promise.resolve();
}

beforeAll(() => {
  loadSignals();
  customElements.define('providers-store-page', StorePage);
  customElements.define('providers-store-page-2', class extends StorePage {});
  customElements.define('providers-layout-page', LayoutPage);
  customElements.define('providers-other-page', OtherPage);
  customElements.define('providers-error-page', ErrorPage);
  customElements.define('providers-hydrated-page', HydratedPage);
});

afterEach(() => {
  app?.[Symbol.dispose]();
  app = undefined;
  seen.connected = [];
  seen.removed = [];
  vi.restoreAllMocks();
});

describe('withRouteProviders', () => {
  it('provides the values of a route to its element and to the routes nested in it, disposed of once left', async () => {
    const Nested = customElements.get('providers-store-page-2') as typeof StorePage;
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'shop', component: LayoutPage, providers: [Store], children: [{ path: ':id', component: Nested }] }
    ], '/', false);
    await harness.navigate('/shop/1');
    const store = seen.connected[0]!;
    expect(store).toBeInstanceOf(Store);
    expect(inject(harness.page()!, Store)).toBe(store);
    await harness.navigate('/shop/2');
    expect(inject(harness.page()!.querySelector('providers-store-page-2')!, Store)).toBe(store);
    await harness.navigate('/');
    // the page left still read it while removed
    expect(seen.removed.at(-1)).toEqual({ store, disposed: false });
    await pruned();
    expect(store.disposed).toBe(true);
    expect(inject(harness.outlet, Store, { optional: true })).toBeUndefined();
  });

  it('shares the values of a route without element between the routes nested in it', async () => {
    const harness = await start([
      { path: '', component: OtherPage },
      {
        path: 'admin',
        providers: [ParentStore, { token: Store, factory: () => new Store() }],
        children: [{ path: 'users', component: StorePage }, { path: 'settings', component: StorePage, providers: [] }]
      }
    ]);
    await harness.navigate('/admin/users');
    const store = seen.connected[0]!;
    await harness.navigate('/admin/settings');
    await pruned();
    expect(seen.connected[1]).toBe(store);
    expect(store.disposed).toBe(false);
    expect(inject(harness.page()!, ParentStore)).toBeInstanceOf(ParentStore);
  });

  it('keeps the values with other parameters, another query, refresh() and force', async () => {
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'items/:id', component: StorePage, providers: [Store], preload: { value: () => 1 } }
    ]);
    await harness.navigate('/items/1');
    const store = seen.connected[0]!;
    await harness.navigate('/items/2?sort=name');
    await harness.router.refresh();
    await harness.navigate('/items/2', { force: true });
    await pruned();
    expect(seen.connected.at(-1)).toBe(store);
    expect(seen.connected).toHaveLength(2);
    expect(store.disposed).toBe(false);
  });

  it('gives the guards the values of their route, else the ones of the root, when withBases() alone brings the guards', async () => {
    const answers: unknown[] = [];
    const guard = ({ inject }: { readonly inject: GuardInject }): true => {
      answers.push(inject(Store, { optional: true }), inject(Router));
      return true;
    };
    app = await startRouter([
      { path: '', component: OtherPage, canActivate: [guard] },
      { path: 'shop', component: StorePage, providers: [Store], canActivate: [guard] }
    ], { url: '/', features: [withRouteProviders(), withBases({ en: '/' })] });
    expect(await app.navigate('/shop')).toBe('done');
    expect(answers).toEqual([undefined, app.router, expect.any(Store), app.router]);
    expect(answers[2]).toBe(seen.connected[0]);
  });

  it('gives canActivate guards and preloads the values of their route, canMatch guards the ones of the routes above', async () => {
    const answers: Record<string, unknown> = {};
    const harness = await start([
      { path: '', component: OtherPage, canActivate: [({ inject }) => { answers.root = inject(Store, { optional: true }); return true; }] },
      {
        path: 'shop',
        component: LayoutPage,
        providers: [ParentStore],
        children: [{
          path: ':id',
          component: StorePage,
          providers: [Store],
          canMatch: [({ inject }) => { answers.match = [inject(Store, { optional: true }), inject(ParentStore)]; return true; }],
          canActivate: [({ inject }) => { answers.activate = inject(Store); return true; }],
          preload: { store: ({ inject }) => inject(Store) }
        }]
      }
    ], '/shop/1');
    expect(answers.match).toEqual([undefined, expect.any(ParentStore)]);
    expect(harness.router.preloaded().store).toBe(answers.activate);
    expect(seen.connected[0]).toBe(answers.activate);
    await harness.navigate('/');
    expect(answers.root).toBeUndefined();
  });

  it('keeps the values a navigation refused created until the next page is shown', async () => {
    let made: Store | undefined;
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'other', component: OtherPage },
      { path: 'shop', component: StorePage, providers: [Store], canActivate: [({ inject }) => { made = inject(Store); return false; }] }
    ]);
    expect(await harness.navigate('/shop')).toBe('blocked');
    await pruned();
    expect(made!.disposed).toBe(false);
    await harness.navigate('/other');
    await pruned();
    expect(made!.disposed).toBe(true);
  });

  it('keeps the values of the navigation in progress, and gives a page the ones its prefetched preloads read', async () => {
    let release!: () => void;
    let made: Store | undefined;
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'other', component: OtherPage, preload: { value: () => new Promise<void>(resolve => (release = resolve)) } },
      { path: 'shop', component: StorePage, providers: [Store], preload: { store: async ({ inject }) => (made = inject(Store)) } }
    ]);
    await prefetch(harness.router, '/shop', { preloads: true });
    await harness.navigate('/shop');
    expect(seen.connected[0]).toBe(made);
    // a navigation in progress creates values while the page shown changes
    const leaving = harness.router.navigate('/other');
    await Promise.resolve();
    expect(made!.disposed).toBe(false);
    release();
    await leaving;
    await pruned();
    expect(made!.disposed).toBe(true);
  });

  it.each<[string, (router: Router) => unknown]>([
    ['refresh()', router => router.refresh()],
    ['dropKeptPages()', dropKeptPages]
  ])('keeps the values the navigation in progress created while %s runs, disposed of when it shows no page', async (_name, run) => {
    const task = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));
    const made: Store[] = [];
    const loading = [Promise.withResolvers<typeof StorePage>(), Promise.withResolvers<typeof StorePage>()];
    const route = (path: string, index: number): Route => ({ path, providers: [Store], load: () => loading[index].promise, preload: { store: async ({ inject }) => made.push(inject(Store)) } });
    app = await startRouter([{ path: '', component: OtherPage }, route('shop', 0), route('broken', 1)], { features: [withPreloads(), withRouteProviders(), withKeepAlive()] });
    const { router } = app;
    const shown = router.navigate('/shop');
    await task();
    await run(router);
    await task();
    loading[0].resolve(StorePage);
    expect(await shown).toBe('done');
    await pruned();
    expect(seen.connected).toEqual([made[0]]);
    expect(made[0].disposed).toBe(false);

    const failed = router.navigate('/broken');
    await task();
    await run(router);
    await task();
    // refresh() preloads the page shown again
    const last = made.findLast(store => store !== made[0])!;
    expect([made[0].disposed, last.disposed]).toEqual([false, false]);
    loading[1].reject(new Error('no such file'));
    await expect(failed).rejects.toThrow('no such file');
    await pruned();
    expect([made[0].disposed, last.disposed]).toEqual([false, true]);
  });

  it('preloads again the values prefetched which read the values of a route disposed of since, not the others', async () => {
    const made: Store[] = [];
    const news = vi.fn(() => Promise.resolve('news'));
    app = await startRouter([
      { path: '', component: OtherPage },
      { path: 'shop', component: StorePage, providers: [Store], preload: { store: async ({ inject }) => made.push(inject(Store)) } },
      { path: 'news', component: OtherPage, preload: { news } }
    ], { features: [withPreloads(), withRouteProviders(), withKeepAlive()] });
    await prefetch(app.router, '/shop', { preloads: true });
    dropKeptPages(app.router);
    expect(made[0].disposed).toBe(true);
    await app.navigate('/shop');
    expect(seen.connected).toEqual([made[1]]);

    await app.navigate('/');
    await prefetch(app.router, '/news', { preloads: true });
    await prefetch(app.router, '/shop', { preloads: true });
    dropKeptPages(app.router);
    expect(made[2].disposed).toBe(true);
    await app.navigate('/news');
    expect(news).toHaveBeenCalledOnce();
  });

  it('gives an outlet inserted again the values of its route created anew', async () => {
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'shop', component: StorePage, providers: [Store] }
    ], '/', false);
    await harness.navigate('/shop');
    const page = harness.page()!;
    const first = inject(page, Store);
    harness.outlet.remove();
    await harness.navigate('/');
    await harness.navigate('/shop');
    await pruned();
    expect(first.disposed).toBe(true);
    document.body.append(harness.outlet);
    await harness.settled();
    expect(harness.page()).toBe(page);
    const again = inject(page, Store);
    expect(again).not.toBe(first);
    expect(again.disposed).toBe(false);
  });

  it('gives an error page the values of the route declaring it, and none to the error page of the options', async () => {
    let fail = true;
    const harness = await start([
      { path: '', component: OtherPage },
      {
        path: 'shop',
        component: StorePage,
        providers: [Store],
        errorComponent: ErrorPage,
        preload: { value: () => { if (fail) { throw new Error('down'); } return 1; } }
      },
      { path: 'other', component: OtherPage, preload: { value: () => { throw new Error('down'); } } }
    ]);
    await harness.navigate('/shop');
    expect(harness.page()).toBeInstanceOf(ErrorPage);
    expect(inject(harness.page()!, Store)).toBeInstanceOf(Store);
    fail = false;
    await expect(harness.navigate('/other')).rejects.toThrow('down');
  });

  it('disposes of the values once a view transition showed the page leaving them', async () => {
    let update: (() => Promise<void> | void) | undefined;
    const start = (options: StartViewTransitionOptions | ViewTransitionUpdateCallback): ViewTransition => {
      // a plain callback where `ViewTransition` has no types
      update = typeof options === 'function' ? options : options.update!;
      const skipped = Promise.reject(new DOMException('Skipped', 'AbortError'));
      skipped.catch(() => undefined);
      return { updateCallbackDone: new Promise<void>(resolve => setTimeout(() => resolve(update!() as undefined))), ready: skipped, finished: skipped } as unknown as ViewTransition;
    };
    Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true });
    try {
      app = await startRouter([
        { path: '', component: OtherPage },
        { path: 'shop', component: StorePage, providers: [Store] }
      ], { features: [withViewTransitions(), withRouteProviders()] });
      await app.navigate('/shop');
      const store = seen.connected[0]!;
      await app.navigate('/');
      await pruned();
      expect(update).toBeDefined();
      expect(seen.removed.at(-1)).toEqual({ store, disposed: false });
      expect(store.disposed).toBe(true);
    } finally {
      delete (document as { startViewTransition?: unknown }).startViewTransition;
    }
  });

  it('gives a canDeactivate guard the values of the route it leaves', async () => {
    let read: Store | undefined;
    const harness = await start([
      { path: '', component: OtherPage },
      { path: 'shop', component: StorePage, providers: [Store], canDeactivate: [(_element, { inject }) => { read = inject(Store); return true; }] }
    ]);
    await harness.navigate('/shop');
    await harness.navigate('/');
    expect(read).toBe(seen.connected[0]);
  });

  it('gives the element the server rendered the values of its route before its hydration starts', async () => {
    const navigation = new FakeNavigation(new URL('/shop', document.baseURI).href);
    (globalThis as { navigation?: unknown }).navigation = navigation;
    const started = provideRoot(provideRouter([{ path: 'shop', component: HydratedPage, providers: [Store] }], withRouteProviders()));
    defineRouterOutlet();
    const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
    const page = outlet.appendChild(new HydratedPage());
    document.body.append(outlet);
    try {
      await started;
      await new Promise(resolve => setTimeout(resolve));
      expect(outlet.firstElementChild).toBe(page);
      expect(page.store).toBeInstanceOf(Store);
      expect(inject(page, Store)).toBe(page.store);
    } finally {
      outlet.remove();
      disposeProviders(document);
      resetRoot();
      delete (globalThis as { navigation?: unknown }).navigation;
    }
  });

  it('keeps the values of a route above read below an outlet the router created again', async () => {
    const harness = await start([
      { path: '', component: OtherPage },
      {
        path: 'app',
        component: LayoutPage,
        children: [{
          path: 'section',
          providers: [ParentStore],
          children: [{ path: 'list', component: OtherPage }, { path: 'detail', component: StorePage, providers: [Store] }]
        }]
      }
    ], '/', false);
    await harness.navigate('/app/section/list');
    const parent = inject(harness.page()!.firstElementChild!, ParentStore);
    // the layout and its outlet created again, the old outlet removed
    await harness.navigate('/app/section/list', { force: true });
    await harness.navigate('/app/section/detail');
    const detail = harness.page()!.querySelector('providers-store-page')!;
    expect(inject(detail, ParentStore)).toBe(parent);
  });

  it('disposes of the values of a route before the ones of the routes above it, every one even when one throws', async () => {
    const order: string[] = [];
    class Outer {
      public [Symbol.dispose](): void {
        order.push('outer');
        throw new Error('outer');
      }
    }
    class Inner {
      public [Symbol.dispose](): void {
        order.push('inner');
        throw new Error('inner');
      }
    }
    let injected: GuardInject | undefined;
    const harness = await start([
      { path: '', component: OtherPage },
      {
        path: 'shop',
        providers: [Outer],
        children: [{ path: 'a', component: OtherPage, providers: [Inner], preload: { values: ({ inject }) => { injected = inject; return [inject(Outer), inject(Inner)]; } } }]
      }
    ]);
    await harness.navigate('/shop/a');
    expect(() => harness.router[Symbol.dispose]()).toThrow(AggregateError);
    expect(order).toEqual(['inner', 'outer']);
    // a preload resuming afterwards creates nothing nobody would dispose of
    expect(() => injected!(Inner)).toThrow('the router is disposed of');
    // an outlet inserted again afterwards holds no injector
    harness.outlet.remove();
    document.body.append(harness.outlet);
    await harness.settled();
    expect(inject(harness.page()!, Inner, { optional: true })).toBeUndefined();
  });

  it('rethrows the one error a value throws while disposed of', async () => {
    class Failing {
      public [Symbol.dispose](): void {
        throw new Error('once');
      }
    }
    const harness = await start([{ path: '', component: StorePage, providers: [Failing] }], '/', false);
    inject(harness.page()!, Failing);
    expect(() => harness.router[Symbol.dispose]()).toThrow('once');
  });

  it('preloads again, going back, the values kept that read the values of a route disposed of since', async () => {
    let calls = 0;
    const other = vi.fn(() => 'other');
    app = await startRouter([
      { path: '', component: OtherPage },
      { path: 'other', component: OtherPage, preload: { other }, preloadKeep: true },
      { path: 'items', component: StorePage, providers: [Store], preload: { store: ({ inject }) => (calls++, inject(Store)) }, preloadKeep: true }
    ], { features: [withPreloads(), withPreloadCache(), withRouteProviders()] });
    await app.navigate('/other');
    await app.navigate('/items');
    await app.navigate('/other');
    await pruned();
    await app.back();
    await pruned();
    expect(calls).toBe(2);
    expect(app.router.preloaded().store).toBe(inject(app.page()!, Store));
    await app.back();
    expect(other).toHaveBeenCalledTimes(2);
    expect(inject(document, Router)).toBe(app.router);
  });

  it('refuses a table with providers without the feature, nested ones included, in a build for production too', async () => {
    await expect(startRouter([{ path: 'shop', component: OtherPage, children: [{ path: 'a', component: OtherPage, providers: [Store] }] }])).rejects.toThrow(
      'the providers of the routes need withRouteProviders() in provideRouter'
    );
  });
});
