// @vitest-environment happy-dom
import { DIToken, disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, type RouterOutlet } from '../../elements/router-outlet/router-outlet.element';
import { ELEMENTS, Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { dropKeptPages } from '../../utils/drop-kept-pages/drop-kept-pages.utils';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { withPreloads } from '../preloads/preloads.feature';
import { withRouteProviders } from '../route-providers/route-providers.feature';
import { withKeepAlive } from './keep-alive.feature';

const REMOVALS = Symbol.for('xaendar.removals');
const DISCARD = Symbol.for('xaendar.discard');

/**
 * What the pages went through: their tag, `+` once connected, `-` once suspended, `x` once destroyed.
 */
let log: string[] = [];

/**
 * A page telling its connections, its suspensions and its destructions apart, as a component of core does.
 */
class Page extends HTMLElement {
  public connectedCallback(): void {
    log.push(`${this.localName} +`);
  }

  public disconnectedCallback(): void {
    log.push(`${this.localName} ${(globalThis as { [REMOVALS]?: number })[REMOVALS] ? 'x' : '-'}`);
  }

  public [DISCARD](): boolean {
    log.push(`${this.localName} x`);
    return true;
  }
}

class ListPage extends Page {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<div id="rows"><p></p></div>';
  }
}
class ItemPage extends Page {}
class OtherPage extends Page {}
class ErrorPage extends Page {}
class LogsPage extends Page {}
class LayoutPage extends Page {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<${ROUTER_OUTLET_TAG}></${ROUTER_OUTLET_TAG}>`;
  }
}

customElements.define('list-page', ListPage);
customElements.define('item-page', ItemPage);
customElements.define('other-page', OtherPage);
customElements.define('error-page', ErrorPage);
customElements.define('logs-page', LogsPage);
customElements.define('layout-page', LayoutPage);

/**
 * A value of a route, telling its disposals.
 */
class Store {
  public disposed = false;

  public [Symbol.dispose](): void {
    this.disposed = true;
  }
}

/**
 * The value of the route `admin`.
 */
const ADMIN = new DIToken<Store>('ADMIN');

/**
 * The value of the route `admin/logs`.
 */
const LOGS = new DIToken<Store>('LOGS');

const ROUTES: readonly Route[] = [
  { path: '', component: OtherPage },
  { path: 'list', component: ListPage, keepAlive: true },
  { path: 'items/:id', component: ItemPage, keepAlive: true },
  {
    path: 'admin',
    component: LayoutPage,
    keepAlive: true,
    providers: [{ token: ADMIN, class: Store }],
    children: [
      { path: 'logs', component: LogsPage, providers: [{ token: LOGS, class: Store }] },
      { path: 'list', component: ListPage, keepAlive: true },
      { path: 'other', component: OtherPage }
    ]
  },
  { path: 'plain', component: LayoutPage, children: [{ path: 'list', component: ListPage, keepAlive: true }, { path: 'other', component: OtherPage }] },
  { path: 'broken', component: ItemPage, errorComponent: ErrorPage, preload: { value: () => Promise.reject(new Error('down')) } }
];

let router: Router;
let outlet: RouterOutlet;

/**
 * Starts the router and connects an outlet.
 *
 * @param path - The path shown.
 * @param feature - What keeps the pages.
 */
async function start(path: string, feature: RouterFeature = withKeepAlive()): Promise<void> {
  (globalThis as { navigation?: unknown }).navigation = new FakeNavigation(location.origin + path);
  await provideRoot(provideRouter(ROUTES, withPreloads(), withRouteProviders(), feature));
  defineRouterOutlet();
  outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
  document.body.append(outlet);
  router = inject(document, Router);
  log = [];
}

/**
 * The page the outlet shows.
 *
 * @returns Its element.
 */
const page = (): HTMLElement => outlet.firstElementChild as HTMLElement;

/**
 * The outlet inside a page.
 *
 * @param element - The page.
 * @returns The outlet.
 */
const inner = (element: HTMLElement): RouterOutlet => element.shadowRoot!.querySelector(ROUTER_OUTLET_TAG)!;

describe('withKeepAlive', () => {
  beforeAll(() => loadSignals());

  beforeEach(() => {
    log = [];
  });

  afterEach(() => {
    outlet.remove();
    disposeProviders(document);
    resetRoot();
  });

  it('shows again the page it kept, suspended meanwhile, destroying the ones of the other routes', async () => {
    await start('/list');
    const list = page();

    await router.navigate('/');
    expect(list.isConnected).toBe(false);
    expect(log).toEqual(['list-page -', 'other-page +']);
    expect(router[ELEMENTS].size).toBe(1);

    await router.navigate('/list');
    expect(page()).toBe(list);
    expect(outlet.childNodes).toHaveLength(1);
    expect(log.slice(2)).toEqual(['other-page x', 'list-page +']);
    expect([...router[ELEMENTS].values()]).toEqual([list]);
  });

  it('shows it again going back in the history', async () => {
    await start('/list');
    const list = page();
    await router.navigate('/');
    await (globalThis as unknown as { navigation: Navigation }).navigation.back().finished;

    expect(page()).toBe(list);
  });

  it('creates the page again for other parameters', async () => {
    await start('/items/1');
    const first = page();
    await router.navigate('/');
    await router.navigate('/items/2');
    const second = page();
    expect(second).not.toBe(first);

    // the page left is kept for the parameters it showed last
    await router.navigate('/items/3');
    expect(page()).toBe(second);
    await router.navigate('/');
    await router.navigate('/items/3');
    expect(page()).toBe(second);
    await router.navigate('/');
    await router.navigate('/items/1');
    expect(page()).not.toBe(first);
  });

  it('creates the page again with force, leaving it kept no longer', async () => {
    await start('/list');
    const list = page();
    await router.navigate('/list', { force: true });
    const second = page();
    expect(second).not.toBe(list);
    expect(log).toContain('list-page x');

    await router.navigate('/');
    await router.navigate('/list', { force: true });
    expect(page()).not.toBe(second);
  });

  it('gives back the scroll of the elements inside it', async () => {
    await start('/list');
    const rows = page().shadowRoot!.querySelector('#rows')!;
    rows.scrollTop = 300;
    rows.scrollLeft = 20;
    page().scrollTop = 10;

    await router.navigate('/');
    // as the browser forgets them
    rows.scrollTop = rows.scrollLeft = 0;
    await router.navigate('/list');

    expect([rows.scrollLeft, rows.scrollTop, page().scrollTop]).toEqual([20, 300, 10]);
  });

  it('forgets the page left the longest ago past the most kept', async () => {
    await start('/list', withKeepAlive({ max: 1 }));
    const list = page();
    await router.navigate('/items/1');
    const item = page();
    // the page shown again is taken before the one left is kept
    await router.navigate('/list');
    expect(page()).toBe(list);
    await router.navigate('/items/1');
    expect(page()).toBe(item);

    await router.navigate('/admin/other');
    await router.navigate('/list');
    expect(page()).not.toBe(list);
  });

  it('keeps no page the server rendered that waits for its hydration', async () => {
    await start('/list');
    page().setAttribute('data-xd-hydrate', 'visible');
    await router.navigate('/');

    expect(log[0]).toBe('list-page x');
  });

  it('keeps the page an error page replaces, never the error page', async () => {
    await start('/list');
    const list = page();
    await router.navigate('/broken');
    expect(page()).toBeInstanceOf(ErrorPage);
    await router.navigate('/list');

    expect(page()).toBe(list);
    expect(log).toContain('error-page x');
  });

  it('shows no page once the path matches no route, and the one kept afterwards', async () => {
    await start('/list');
    const list = page();
    await router.navigate('/nowhere');
    expect(outlet.childNodes).toHaveLength(0);
    await router.navigate('/list');

    expect(page()).toBe(list);
  });

  describe('destroys a page it keeps no longer', () => {
    /**
     * What the pages of a tag went through since the start, which connected the first one, without the others.
     *
     * @param tag - The tag.
     * @returns Its entries of the log.
     */
    const steps = (tag: string): string => log.filter(entry => entry.startsWith(tag)).map(entry => entry.slice(-1)).join('');

    it('past the most kept', async () => {
      await start('/list', withKeepAlive({ max: 1 }));
      await router.navigate('/items/1');
      expect(steps('list-page')).toBe('-');
      await router.navigate('/');

      expect(steps('list-page')).toBe('-x');
      expect(steps('item-page')).toBe('+-');
    });

    it('created again with force or for other parameters', async () => {
      await start('/list');
      await router.navigate('/items/1');
      await router.navigate('/list', { force: true });
      expect(steps('list-page')).toBe('-x+');

      await router.navigate('/items/2');
      expect(steps('item-page')).toBe('+-x+');
    });

    it('dropped, or disposing of the router', async () => {
      await start('/list');
      await router.navigate('/');
      dropKeptPages(router);
      expect(steps('list-page')).toBe('-x');

      await router.navigate('/list');
      await router.navigate('/');
      router[Symbol.dispose]();
      expect(steps('list-page')).toBe('-x+-x');
    });

    it('dropped by an effect, which does not follow the signals they read as they are destroyed', async () => {
      await start('/list');
      const user = new Signal.State('ada');
      Object.assign(page(), { [DISCARD]: () => user.get() });
      await router.navigate('/');
      const dropping = new Signal.Computed(() => dropKeptPages(router));
      dropping.get();
      expect(Signal.subtle.introspectSources(dropping)).toEqual([]);
    });

    it('with the components inside it, through the shadow roots', async () => {
      await start('/admin/logs');
      page().innerHTML = '<item-page></item-page><p></p>';
      await router.navigate('/');
      dropKeptPages(router);

      expect(log.filter(entry => entry.endsWith('x'))).toEqual(['layout-page x', 'item-page x', 'logs-page x']);
    });

    it('as its outlet leaves the document, without waiting for a navigation, unless it is only moved', async () => {
      await start('/list');
      await router.navigate('/');
      const parent = document.createElement('section');
      document.body.append(parent);
      parent.append(outlet);
      await Promise.resolve();
      expect(steps('list-page')).toBe('-');

      parent.remove();
      await Promise.resolve();
      expect(steps('list-page')).toBe('-x');
    });
  });

  describe('nested outlets', () => {
    it('keep what they show with the page holding them', async () => {
      await start('/admin/logs');
      const admin = page();
      const logs = inner(admin).firstElementChild;
      await router.navigate('/');
      // a navigation with force the page misses creates nothing again in it
      await router.navigate('/', { force: true });
      expect(inner(admin).firstElementChild).toBe(logs);

      await router.navigate('/admin/logs');
      expect(page()).toBe(admin);
      expect(inner(admin).firstElementChild).toBe(logs);
      expect(log).not.toContain('logs-page x');
    });

    it('show the route matched when the page holding them comes back', async () => {
      await start('/admin/logs');
      const admin = page();
      await router.navigate('/');
      await router.navigate('/admin/other');

      expect(page()).toBe(admin);
      expect(inner(admin).firstElementChild).toBeInstanceOf(OtherPage);
      expect(log).toContain('logs-page x');
    });

    it('keep the pages of their own routes, also while the page holding them is kept', async () => {
      await start('/admin/list');
      const admin = page();
      const list = inner(admin).firstElementChild;
      await router.navigate('/admin/other');
      expect(inner(admin).firstElementChild).not.toBe(list);
      await router.navigate('/');
      await router.navigate('/admin/list');

      expect(page()).toBe(admin);
      expect(inner(admin).firstElementChild).toBe(list);
    });

    it('lose their pages with the page holding them', async () => {
      await start('/plain/list');
      const first = inner(page()).firstElementChild;
      await router.navigate('/plain/other');
      await router.navigate('/');
      await router.navigate('/plain/list');

      expect(inner(page()).firstElementChild).not.toBe(first);
    });

    it('update after the outlets above them, whatever the order they are told of a navigation', async () => {
      await start('/admin/logs');
      const admin = page();
      const logs = inner(admin).firstElementChild;
      // the outermost outlet watches its route again, after the inner one
      outlet.disconnectedCallback();
      outlet.connectedCallback();
      await router.navigate('/');

      expect(inner(admin).firstElementChild).toBe(logs);
    });
  });

  describe('the values of the routes', () => {
    it('live as long as a page kept reads them', async () => {
      await start('/admin/logs');
      const admin = page();
      const store = inject(inner(admin), ADMIN);
      const logs = inject(inner(admin).firstElementChild!, LOGS);
      await router.navigate('/');
      expect([store.disposed, logs.disposed]).toEqual([false, false]);

      await router.navigate('/admin/logs');
      expect(inject(inner(page()), ADMIN)).toBe(store);
      expect(inject(inner(page()).firstElementChild!, LOGS)).toBe(logs);
      await router.navigate('/admin/other');
      expect([store.disposed, logs.disposed]).toEqual([false, true]);
    });

    it('are disposed of with the pages dropped', async () => {
      await start('/admin/logs');
      const admin = page();
      const store = inject(inner(admin), ADMIN);
      await router.navigate('/');
      dropKeptPages(router);
      expect(store.disposed).toBe(true);

      await router.navigate('/admin/logs');
      expect(page()).not.toBe(admin);
    });
  });

  it('drops nothing in a router keeping no page, nor without the values of the routes', async () => {
    (globalThis as { navigation?: unknown }).navigation = new FakeNavigation(`${location.origin}/list`);
    const routes: readonly Route[] = [{ path: 'list', component: ListPage, keepAlive: true }, { path: '', component: OtherPage }];
    for (const [features, kept] of [[[], false], [[withKeepAlive()], true]] as const) {
      await provideRoot(provideRouter(routes, ...features));
      defineRouterOutlet();
      outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
      document.body.append(outlet);
      router = inject(document, Router);
      const list = page();
      await router.navigate('/');
      await router.navigate('/list');
      expect(page() === list).toBe(kept);

      const again = page();
      await router.navigate('/');
      expect(() => dropKeptPages(router)).not.toThrow();
      await router.navigate('/list');
      expect(page()).not.toBe(again);
      outlet.remove();
      disposeProviders(document);
      resetRoot();
    }
  });

  it('disposes of the values of the pages kept with the router', async () => {
    await start('/admin/logs');
    const store = inject(inner(page()), ADMIN);
    await router.navigate('/');
    disposeProviders(document);

    expect(store.disposed).toBe(true);
  });
});
