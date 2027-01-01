// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { ELEMENTS, Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, RouterOutlet } from './router-outlet.element';

const ORIGIN = location.origin;
const REMOVALS = Symbol.for('xaendar.removals');
const HYDRATE = Symbol.for('xaendar.hydrate');
const SERVER_CONTENT = Symbol.for('xaendar.serverContent');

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
/**
 * What the constructor of {@link FaultyPage} throws.
 */
const FAULT = new Error('constructor');
/**
 * A page whose constructor throws.
 */
class FaultyPage extends Page {
  constructor() {
    super();
    throw FAULT;
  }
}
/**
 * A page navigating as it connects.
 */
class HurriedPage extends Page {
  public static target: string;
  public static outcome: Promise<unknown>;

  public connectedCallback(): void {
    HurriedPage.outcome = inject(document, Router).navigate(HurriedPage.target).catch((error: unknown) => error);
  }
}
/**
 * A page holding an element with an `id` in its shadow root, where the browser never looks for a fragment.
 */
class AnchoredPage extends Page {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<h2 id="our team">Team</h2>';
  }
}
/**
 * A page the server rendered, waiting for the element holding it to start its hydration, as a component of core does.
 */
class ServerUserPage extends UserPage {
  public readonly [HYDRATE] = vi.fn();
}

customElements.define('home-page', HomePage);
customElements.define('user-page', UserPage);
customElements.define('layout-page', LayoutPage);
customElements.define('logs-page', LogsPage);
customElements.define('faulty-page', FaultyPage);
customElements.define('hurried-page', HurriedPage);
customElements.define('anchored-page', AnchoredPage);
customElements.define('server-user-page', ServerUserPage);

const ROUTES: readonly Route[] = [
  { path: 'faulty', component: FaultyPage },
  { path: '', component: HomePage },
  { path: 'users/:id', component: UserPage },
  { path: 'lazy', load: () => Promise.resolve(UserPage) },
  { path: 'admin', component: LayoutPage, children: [{ path: 'logs', component: LogsPage }, { path: 'about', component: AnchoredPage }] },
  { path: 'about', component: AnchoredPage },
  { path: 'teams', component: UserPage, children: [{ path: ':id' }] },
  { path: 'empty' },
  { path: 'hurried', component: HurriedPage },
  { path: 'refused', component: UserPage, canActivate: [() => false] },
  { path: 'missing', load: () => Promise.reject(new Error('no such file')) },
  { path: 'broken', component: UserPage, errorComponent: HomePage, preload: { user: () => Promise.reject(new Error('down')) } }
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
  await provideRoot(provideRouter(ROUTES, withPreloads()));
  defineRouterOutlet();
  const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
  document.body.append(outlet);
  return { router: inject(document, Router), outlet };
}

/**
 * Starts the router on an URL with an outlet holding the nodes the server rendered, connected as the page loads,
 * before the router shows its first navigation.
 *
 * @param path - The path shown.
 * @param nodes - The nodes the server rendered in the outlet.
 * @returns The router, the outlet and whether it held the nodes while the router started.
 */
async function serve(path: string, ...nodes: Node[]): Promise<{ router: Router, outlet: RouterOutlet, kept: boolean }> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  const started = provideRoot(provideRouter(ROUTES, withPreloads()));
  defineRouterOutlet();
  const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
  outlet.append(...nodes);
  document.body.append(outlet);
  await Promise.resolve();
  const kept = nodes.every((node, i) => outlet.childNodes[i] === node);
  await started;
  await flush();
  return { router: inject(document, Router), outlet, kept };
}

/**
 * Waits for what a navigation queued.
 */
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

beforeAll(() => loadSignals());

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  removals.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RouterOutlet', () => {
  it('is inserted by an effect that follows nothing the router reads', async () => {
    const { router, outlet } = await start('/users/1');
    const inserting = new Signal.Computed(() => document.body.append(outlet));
    inserting.get();
    expect(Signal.subtle.introspectSources(inserting)).toEqual([]);

    await router.navigate('/');
    expect(outlet.firstElementChild).toBeInstanceOf(HomePage);
  });

  describe('the fragment of the first URL', () => {
    it('scrolls to its element once an outlet shows the page holding it, at any depth, once', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      const { router, outlet } = await start('/admin/about#our%20team');
      await flush();

      const nested = outlet.firstElementChild!.shadowRoot!.firstElementChild!;
      expect(scrollIntoView.mock.contexts).toEqual([nested.firstElementChild!.shadowRoot!.getElementById('our team')]);

      await router.navigate('/about', { force: true, scroll: 'preserve' });
      await flush();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('makes Tab go on from its element, unless the page gave the focus to something or the browser goes there itself', async () => {
      const { outlet } = await start('/about#our%20team');
      await flush();
      expect(outlet.firstElementChild!.shadowRoot!.getElementById('our team')!.getAttribute('tabindex')).toBe('-1');

      for (const [loading, field, from] of [['complete', false, true], ['complete', true, false], ['interactive', false, false]] as const) {
        disposeProviders(document);
        resetRoot();
        document.body.replaceChildren();
        vi.spyOn(document, 'readyState', 'get').mockReturnValue(loading);
        const heading = document.createElement('h2');
        heading.id = 'light';
        document.body.append(heading, document.createElement('input'));
        if (field) {
          document.querySelector('input')!.focus();
        }

        await start('/#light');
        await flush();
        expect(heading.hasAttribute('tabindex')).toBe(from);
        expect(document.activeElement).toBe(field ? document.querySelector('input') : document.body);
      }
    });

    it('leaves a reader who scrolled where they are', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      vi.stubGlobal('scrollY', 120);
      await start('/about#our%20team');
      await flush();

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('looks for it no longer once another navigation starts', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      const { router } = await start('/#our%20team');
      await flush();
      expect(scrollIntoView).not.toHaveBeenCalled();

      await router.navigate('/about', { scroll: 'preserve' });
      await flush();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('leaves the scroll to the browser for a reload and a move in the history', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      for (const navigationType of ['reload', 'traverse']) {
        navigation = new FakeNavigation(`${ORIGIN}/about#our%20team`);
        (navigation as unknown as { activation: unknown }).activation = { navigationType };
        (globalThis as { navigation?: unknown }).navigation = navigation;
        await provideRoot(provideRouter(ROUTES, withPreloads()));
        defineRouterOutlet();
        document.body.append(document.createElement(ROUTER_OUTLET_TAG));
        await flush();
        expect(document.body.querySelector('anchored-page')).not.toBeNull();
        document.body.replaceChildren();
        disposeProviders(document);
        resetRoot();
      }

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('scrolls to it in the shadow root of a page the server rendered, where the browser does not look', async () => {
      const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
      const page = new AnchoredPage();
      await serve('/about#our%20team', page);
      expect(scrollIntoView.mock.contexts).toEqual([page.shadowRoot!.getElementById('our team')]);
    });
  });

  describe('the autofocus of the first URL', () => {
    /**
     * Creates the page the server rendered, holding a field with `autofocus` in its shadow root.
     */
    function renderPage() {
      const page = new HomePage();
      const root = page.shadowRoot ?? page.attachShadow({ mode: 'open' });
      const field = root.appendChild(document.createElement('input'));
      field.setAttribute('autofocus', '');
      return { page, root, field };
    }

    it('gives it the focus once an outlet shows the page holding it, in its shadow root too', async () => {
      const { page, root, field } = renderPage();
      await serve('/', page);
      expect(root.activeElement).toBe(field);
    });

    it('leaves the focus the page or the reader gave, and a reader who scrolled, where they are', async () => {
      const { page, field } = renderPage();
      const focus = vi.spyOn(field, 'focus');
      const other = document.body.appendChild(document.createElement('input'));
      other.focus();
      await serve('/', page);
      expect(document.activeElement).toBe(other);

      disposeProviders(document);
      resetRoot();
      document.body.replaceChildren();
      vi.stubGlobal('scrollY', 120);
      await serve('/', page);
      expect(focus).not.toHaveBeenCalled();
    });

    it('leaves it to the browser for a fragment, a reload and a move in the history', async () => {
      const { page, field } = renderPage();
      const focus = vi.spyOn(field, 'focus');
      onTestFinished(() => void delete (FakeNavigation.prototype as { activation?: unknown }).activation);
      await serve('/#missing', page);
      for (const navigationType of ['reload', 'traverse']) {
        disposeProviders(document);
        resetRoot();
        document.body.replaceChildren();
        Object.assign(FakeNavigation.prototype, { activation: { navigationType } });
        await serve('/', page);
      }

      expect(focus).not.toHaveBeenCalled();
    });
  });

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

  it.each<[string, unknown]>([['/refused', 'blocked'], ['/missing', new Error('no such file')]])('keeps the URL of a page navigating as it connects to %s, never shown', async (target, outcome) => {
    HurriedPage.target = target;
    const { router, outlet } = await start('/');
    await router.navigate('/hurried').catch(() => undefined);
    expect(await HurriedPage.outcome).toEqual(outcome);
    await flush();
    await flush();
    expect(navigation.history.slice(0, 2).map(({ url }) => url)).toEqual([`${ORIGIN}/`, `${ORIGIN}/hurried`]);
    expect(navigation.index).toBe(1);
    expect(router.path()).toBe('/hurried');
    expect(outlet.firstElementChild).toBeInstanceOf(HurriedPage);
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

  it('keeps the element with and without a parameter given by a nested route without element', async () => {
    const { router, outlet } = await start('/teams');
    const page = outlet.firstElementChild;
    const ids = [router.params().id];
    for (const target of ['/teams/42', '/teams/43', '/teams']) {
      await router.navigate(target);
      await flush();
      ids.push(router.params().id);
      expect(outlet.firstElementChild).toBe(page);
    }

    expect(page).toBeInstanceOf(UserPage);
    expect(ids).toEqual([undefined, '42', '43', undefined]);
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

  it('finds the outlet above it through a form whose control is named parentNode', async () => {
    const { outlet } = await start('/admin/logs');
    const form = document.createElement('form');
    const input = document.createElement('input');
    const inner = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
    form.append(input, inner);
    Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
    outlet.firstElementChild!.append(form);
    expect(inner.depth).toBe(1);
  });

  it('stops at a document whose element is named host', async () => {
    const image = document.body.appendChild(document.createElement('img'));
    Object.defineProperty(document, 'host', { value: image, configurable: true });
    try {
      const { outlet } = await start('/admin/logs');
      expect(outlet.depth).toBe(0);
    } finally {
      delete (document as { host?: unknown }).host;
      image.remove();
    }
  });

  it('reads the parents as properties where the DOM has no accessor, as the one of the server', async () => {
    const { outlet } = await start('/admin/logs');
    const inner = (outlet.firstElementChild as LayoutPage).shadowRoot!.firstElementChild as RouterOutlet;
    vi.stubGlobal('Node', undefined);
    try {
      inner.remove();
      (outlet.firstElementChild as LayoutPage).shadowRoot!.append(inner);
      expect(inner.depth).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('gives the router back the element of an outlet removed, a page left never kept by its nested outlets', async () => {
    const { router, outlet } = await start('/admin/logs');
    expect(router[ELEMENTS].size).toBe(2);
    await router.navigate('/');
    await flush();
    expect([...router[ELEMENTS].values()]).toEqual([outlet.firstElementChild]);
    const home = outlet.firstElementChild;
    outlet.remove();
    expect(router[ELEMENTS].size).toBe(0);
    document.body.append(outlet);
    expect([...router[ELEMENTS].values()]).toEqual([home]);
    await router.navigate('/broken');
    await flush();
    outlet.remove();
    document.body.append(outlet);
    expect(router[ELEMENTS].size).toBe(0);
    await router.navigate('/empty');
    await flush();
    outlet.remove();
    document.body.append(outlet);
    expect(router[ELEMENTS].size).toBe(0);
  });

  it('stops nothing when removed after a connection that found no router', async () => {
    const { outlet } = await start('/');
    outlet.remove();
    disposeProviders(document);
    resetRoot();
    expect(() => document.body.append(outlet)).toThrow();
    expect(() => outlet.disconnectedCallback()).not.toThrow();
  });

  it('does nothing for a connection told once it left the page, as the ones of a page inserted whose outlet above shows another route', async () => {
    const { router, outlet } = await start('/admin/logs');
    const inner = outlet.firstElementChild!.shadowRoot!.querySelector<RouterOutlet>(ROUTER_OUTLET_TAG)!;
    const page = inner.firstElementChild;
    inner.remove();
    expect(() => inner.connectedCallback()).not.toThrow();
    expect(() => inner.disconnectedCallback()).not.toThrow();
    outlet.firstElementChild!.shadowRoot!.append(inner);
    expect(inner.firstElementChild).toBe(page);
    expect([...router[ELEMENTS].values()]).toContain(page);
  });

  it('queues one update for several changes made without a navigation, none once a navigation made it', async () => {
    const { router, outlet } = await start('/');
    const update = vi.spyOn(outlet as unknown as { _update: () => void }, '_update');
    const queued: VoidFunction[] = [];
    const queueing = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));
    try {
      await router.refresh();
      await router.refresh();
      expect(queued.length).toBe(1);
      queued[0]();
      expect(update).toHaveBeenCalledOnce();

      await router.refresh();
      await navigation.navigate(`${ORIGIN}/users/1`).finished;
      expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
      expect(update).toHaveBeenCalledTimes(2);
      queued.forEach(callback => callback());
      expect(update).toHaveBeenCalledTimes(2);

      // removed before its update, it shows what the router does once inserted again
      await router.refresh();
      outlet.remove();
      queued.at(-1)!();
      expect(update).toHaveBeenCalledTimes(2);
    } finally {
      queueing.mockRestore();
    }

    document.body.append(outlet);
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
  });

  it('replaces the page left before anything reading the router runs, whatever was notified first', async () => {
    const { router, outlet } = await start('/users/1');
    outlet.remove();
    const seen: [string, Element | null][] = [];
    // an effect outside of the outlets, notified before them for it reads the router before they do: the active entry of
    // a menu
    const path = new Signal.Computed(() => router.path());
    const watcher = new Signal.subtle.Watcher(() => queueMicrotask(() => seen.push([path.get(), outlet.firstElementChild])));
    watcher.watch(path);
    path.get();
    document.body.append(outlet);

    await router.navigate('/admin/logs');
    watcher.unwatch(path);

    const layout = outlet.firstElementChild as LayoutPage;
    expect(layout).toBeInstanceOf(LayoutPage);
    expect(layout.shadowRoot!.firstElementChild!.firstElementChild).toBeInstanceOf(LogsPage);
    expect(seen).toEqual([['/admin/logs', layout]]);
  });

  it('leaves uncaught what the constructor of a page throws, the navigation going on', async () => {
    const { router, outlet } = await start('/');
    const queued: VoidFunction[] = [];
    const queueing = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queued.push(callback));

    expect(await router.navigate('/faulty')).toBe('done');
    queueing.mockRestore();

    expect(() => queued.forEach(callback => callback())).toThrow(FAULT);
    expect(outlet.childElementCount).toBe(0);
    await router.navigate('/users/1');
    expect(outlet.firstElementChild).toBeInstanceOf(UserPage);
  });

  describe('rendered on the server', () => {
    it('gives the server the class of the element of the route of its depth', async () => {
      const { outlet } = await start('/admin/logs');
      const inner = (outlet.firstElementChild as LayoutPage).shadowRoot!.firstElementChild as RouterOutlet;
      const content = (element: RouterOutlet): unknown => (element as unknown as Record<symbol, () => unknown>)[SERVER_CONTENT]();
      expect(content(outlet)).toBe(LayoutPage);
      expect(content(inner)).toBe(LogsPage);
      expect(inner.depth).toBe(1);
      const deeper = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
      inner.firstElementChild!.attachShadow({ mode: 'open' }).append(deeper);
      expect(content(deeper)).toBeUndefined();
    });

    it('gives nothing to the server in the bundle of the browser', async () => {
      vi.stubGlobal('__XAENDAR_SERVER__', false);
      vi.resetModules();
      const browser = await import('./router-outlet.element');
      vi.unstubAllGlobals();
      const define = vi.fn();
      browser.defineRouterOutlet({ get: () => undefined, define } as unknown as CustomElementRegistry);

      expect(define).toHaveBeenCalledWith(ROUTER_OUTLET_TAG, browser.RouterOutlet);
      expect(SERVER_CONTENT in browser.RouterOutlet.prototype).toBe(false);
      expect(SERVER_CONTENT in RouterOutlet.prototype).toBe(true);
    });

    it('keeps the page of the server until the router shows its route, then adopts it and starts its hydration', async () => {
      const page = new ServerUserPage();
      const { router, outlet, kept } = await serve('/lazy', page);
      expect(kept).toBe(true);
      expect([...outlet.childNodes]).toEqual([page]);
      expect(page[HYDRATE]).toHaveBeenCalledTimes(1);
      expect([...router[ELEMENTS].values()]).toEqual([page]);
      expect(removals).toEqual([]);
      await router.navigate('/users/1');
      await flush();
      expect(outlet.firstElementChild).not.toBe(page);
      expect(removals).toEqual([true]);
    });

    it('removes what it holds for a page out of the base, which shows no route', async () => {
      const base = document.createElement('base');
      base.href = `${ORIGIN}/app/`;
      document.head.append(base);
      try {
        const { router, outlet } = await serve('/elsewhere', document.createElement('p'));
        expect(router.matches()).toEqual([]);
        expect(outlet.childNodes.length).toBe(0);
      } finally {
        base.remove();
      }
    });

    it('adopts an element starting no hydration, and the element of an error page', async () => {
      const plain = new UserPage();
      expect((await serve('/users/1', plain)).outlet.firstElementChild).toBe(plain);
      document.body.replaceChildren();
      disposeProviders(document);
      resetRoot();
      const failed = new HomePage();
      const { router, outlet } = await serve('/broken', failed);
      expect(router.error()).toEqual(new Error('down'));
      expect(router[ELEMENTS].size).toBe(0);
      expect(outlet.firstElementChild).toBe(failed);
    });

    it('replaces what the server rendered when it is not the only element of the route', async () => {
      const other = new HomePage();
      expect((await serve('/users/1', other)).outlet.firstElementChild).toBeInstanceOf(UserPage);
      expect(removals).toEqual([true]);
      for (const nodes of [[new UserPage(), new UserPage()], [new UserPage(), document.createTextNode(' ')], [document.createTextNode('server')]]) {
        document.body.replaceChildren();
        disposeProviders(document);
        resetRoot();
        const { outlet } = await serve('/users/1', ...nodes);
        expect([...outlet.childNodes]).toEqual([expect.any(UserPage)]);
        expect(outlet.firstChild).not.toBe(nodes[0]);
      }
    });
  });
});
