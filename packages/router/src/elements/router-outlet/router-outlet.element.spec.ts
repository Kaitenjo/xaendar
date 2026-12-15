// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ELEMENTS, Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing/fake-navigation';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, RouterOutlet } from './router-outlet.element';

const ORIGIN = location.origin;
const REMOVALS = Symbol.for('xaendar.removals');

/**
 * What the pages saw when removed: whether the removal counted as one of the framework.
 */
const removals: boolean[] = [];

/**
 * A page recording whether its removal is one of the framework, as a component of core reads it.
 */
class Page extends HTMLElement {
  public disconnectedCallback(): void {
    removals.push(((globalThis as { [REMOVALS]?: number })[REMOVALS] ?? 0) > 0);
  }
}

class HomePage extends Page {}
class UserPage extends Page {}
class LayoutPage extends Page {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<${ROUTER_OUTLET_TAG}></${ROUTER_OUTLET_TAG}>`;
  }
}
class LogsPage extends Page {}

customElements.define('home-page', HomePage);
customElements.define('user-page', UserPage);
customElements.define('layout-page', LayoutPage);
customElements.define('logs-page', LogsPage);

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'users/:id', component: UserPage },
  { path: 'lazy', load: () => Promise.resolve(UserPage) },
  { path: 'admin', component: LayoutPage, children: [{ path: 'logs', component: LogsPage }] },
  { path: 'empty' }
];

let navigation: FakeNavigation;

/**
 * Starts the router on an URL and connects an outlet.
 *
 * @param path - The path shown.
 * @returns The router and the outlet.
 */
async function start(path: string): Promise<{ router: Router, outlet: RouterOutlet }> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(ROUTES));
  defineRouterOutlet();
  const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
  document.body.append(outlet);
  return { router: inject(document, Router), outlet };
}

/**
 * Waits for the outlets to update, in a microtask after a navigation.
 */
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

beforeAll(() => loadSignals());

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  removals.length = 0;
});

describe('RouterOutlet', () => {
  it('defines the outlet once per registry', () => {
    defineRouterOutlet();
    defineRouterOutlet();
    expect(customElements.get(ROUTER_OUTLET_TAG)).toBe(RouterOutlet);
  });

  it('shows the element of the route, destroying the one it replaces', async () => {
    const { router, outlet } = await start('/');
    expect(outlet.firstElementChild).toBeInstanceOf(HomePage);
    await router.navigate('/users/1');
    await flush();
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
    expect(outlet.children.length).toBe(1);
    expect(removals).toEqual([true]);
    expect((globalThis as { [REMOVALS]?: number })[REMOVALS]).toBe(0);
  });

  it('tells the router the element it shows, for the canDeactivate guards', async () => {
    const { router, outlet } = await start('/');
    const [home] = router.matches();
    expect([...router[ELEMENTS]]).toEqual([[expect.objectContaining({ route: home }), outlet.firstElementChild]]);
    await router.navigate('/users/1');
    await flush();
    expect([...router[ELEMENTS].values()]).toEqual([outlet.firstElementChild]);
  });

  it('keeps the element when only the query, the parameters, the fragment or the data change', async () => {
    const { router, outlet } = await start('/users/1');
    const page = outlet.firstElementChild;
    await router.navigate('/users/2?tab=posts#bio', { data: { from: 'list' } });
    await router.navigate('?tab=likes');
    await flush();
    expect(outlet.firstElementChild).toBe(page);
    expect(removals).toEqual([]);
  });

  it('creates the element again for a navigation forced to the current URL', async () => {
    const { router, outlet } = await start('/users/1');
    const page = outlet.firstElementChild;
    await router.navigate('/users/1', { force: true });
    await flush();
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
    expect(outlet.firstElementChild).not.toBe(page);
  });

  it('shows the element of a lazy route once loaded, and nothing for a route without element', async () => {
    const { router, outlet } = await start('/lazy');
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
    await router.navigate('/empty');
    await flush();
    expect(outlet.children.length).toBe(0);
    await router.navigate('/nowhere');
    await flush();
    expect(outlet.children.length).toBe(0);
  });

  it('shows the nested route in the outlet inside the element of its parent route', async () => {
    const { router, outlet } = await start('/admin/logs');
    const layout = outlet.firstElementChild as LayoutPage;
    const inner = layout.shadowRoot!.firstElementChild as RouterOutlet;
    expect(outlet.depth).toBe(0);
    expect(inner.depth).toBe(1);
    expect(inner.firstElementChild).toBeInstanceOf(LogsPage);
    await router.navigate('/admin');
    await flush();
    expect(outlet.firstElementChild).toBe(layout);
    expect(inner.children.length).toBe(0);
  });

  it('keeps its element while removed with the DOM APIs, updating it once inserted again', async () => {
    const { router, outlet } = await start('/users/1');
    const page = outlet.firstElementChild;
    outlet.remove();
    await router.navigate('/users/2');
    await flush();
    document.body.append(outlet);
    expect(outlet.firstElementChild).toBe(page);
    outlet.remove();
    await router.navigate('/');
    await flush();
    expect(outlet.firstElementChild).toBe(page);
    document.body.append(outlet);
    expect(outlet.firstElementChild).toBeInstanceOf(HomePage);
  });

  it('queues one update for several changes, none once removed', async () => {
    const { router, outlet } = await start('/');
    const queued: VoidFunction[] = [];
    const queueing = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));
    try {
      await navigation.navigate(`${ORIGIN}/users/1`).finished;
      await navigation.navigate(`${ORIGIN}/users/2`).finished;
    } finally {
      queueing.mockRestore();
    }

    expect(queued.length).toBe(1);
    outlet.remove();
    queued[0]();
    expect(outlet.firstElementChild).toBeInstanceOf(HomePage);
    document.body.append(outlet);
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
    expect(router.params()).toEqual({ id: '2' });
  });
});
