// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { BINDINGS, Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing/fake-navigation';
import type { Route } from '../../types/route.type';
import { provideRouter, withComponentInputBinding } from '../../utils/provide-router/provide-router.utils';
import { defineRouterOutlet, ROUTER_OUTLET_TAG, type RouterOutlet } from './router-outlet.element';

const ORIGIN = location.origin;

/**
 * A page recording what the router wrote into its inputs, and what it saw when it connected.
 */
class InputPage extends HTMLElement {
  public writes: [string, unknown][] = [];
  public atConnection: Record<string, unknown> = {};
  /**
   * A field: never written.
   */
  public field = 'field';
  private _id: unknown;
  private _tab: unknown;
  private _user: unknown;
  private _note: unknown;

  public get id(): string {
    return this._id as string;
  }

  public set id(value: unknown) {
    this._id = value;
    this.writes.push(['id', value]);
  }

  public get tab(): unknown {
    return this._tab;
  }

  public set tab(value: unknown) {
    this._tab = value;
    this.writes.push(['tab', value]);
  }

  public get user(): unknown {
    return this._user;
  }

  public set user(value: unknown) {
    this._user = value;
    this.writes.push(['user', value]);
  }

  public get note(): unknown {
    return this._note;
  }

  public set note(value: unknown) {
    this._note = value;
    this.writes.push(['note', value]);
  }

  /**
   * A getter without setter: never written.
   */
  public get readonlyValue(): string {
    return 'read';
  }

  public method(): string {
    return 'method';
  }

  public connectedCallback(): void {
    this.atConnection = { id: this._id, tab: this._tab, user: this._user, note: this._note };
  }
}

class ChildPage extends InputPage {}
class LayoutPage extends InputPage {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<${ROUTER_OUTLET_TAG}></${ROUTER_OUTLET_TAG}>`;
  }
}

/**
 * A component of core as the router reads it: its inputs from the metadata, `id` and `tab` (aliased `tabName`), never
 * its other setters (an `@Inject`).
 */
class ComponentPage extends InputPage {}
Object.defineProperty(ComponentPage, Symbol.for('Symbol.metadata'), { value: { selector: 'component-page', aliasToAttribute: { id: 'id', tabName: 'tab' } } });
/**
 * A component of core without inputs.
 */
class BareComponentPage extends InputPage {}
Object.defineProperty(BareComponentPage, Symbol.for('Symbol.metadata'), { value: { selector: 'bare-component-page' } });

customElements.define('input-page', InputPage);
customElements.define('component-page', ComponentPage);
customElements.define('bare-component-page', BareComponentPage);
customElements.define('input-child-page', ChildPage);
customElements.define('input-layout-page', LayoutPage);

const ROUTES: readonly Route[] = [
  { path: '', component: InputPage },
  { path: 'users/:id', component: InputPage, preload: { user: ({ params }) => ({ name: params.id }), note: () => 'preloaded' } },
  { path: 'org/:org', component: LayoutPage, preload: { user: () => 'parent' }, children: [
    { path: 'item/:tab', component: ChildPage, preload: { note: () => 'child' } }
  ] },
  { path: 'component/:id', component: ComponentPage, preload: { user: () => 'preloaded' } },
  { path: 'bare/:id', component: BareComponentPage },
  { path: 'empty' }
];

let navigation: FakeNavigation;

/**
 * Starts the router on an URL and connects an outlet.
 *
 * @param path - The path shown.
 * @param bind - Whether the inputs are bound.
 * @returns The router and the outlet.
 */
async function start(path: string, bind = true): Promise<{ router: Router, outlet: RouterOutlet }> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(bind ? provideRouter(ROUTES, withComponentInputBinding()) : provideRouter(ROUTES));
  defineRouterOutlet();
  const outlet = document.createElement(ROUTER_OUTLET_TAG) as RouterOutlet;
  document.body.append(outlet);
  return { router: inject(document, Router), outlet };
}

/**
 * Waits for the outlets to update, in a microtask after a navigation.
 */
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * The page an outlet shows.
 *
 * @param outlet - The outlet.
 * @returns Its page.
 */
const pageOf = (outlet: Element): InputPage => outlet.firstElementChild as InputPage;

beforeAll(() => loadSignals());

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('withComponentInputBinding', () => {
  it('gives the option to the router', () => {
    expect(provideRouter(ROUTES, withComponentInputBinding()).length).toBe(4);
    expect(provideRouter(ROUTES).length).toBe(3);
  });

  it('binds nothing without it', async () => {
    const { router, outlet } = await start('/users/1?tab=a', false);
    expect(router[BINDINGS]).toBeUndefined();
    expect(pageOf(outlet).writes).toEqual([]);
  });

  it('writes the query, the parameters, the data and the preloads before the element connects, a preload winning', async () => {
    const { outlet } = await start('/users/1?tab=a&id=query&user=query&note=query&field=x&readonlyValue=x&method=x&innerHTML=x&__proto__=x');
    const page = pageOf(outlet);
    expect(page.atConnection).toEqual({ id: '1', tab: 'a', user: { name: '1' }, note: 'preloaded' });
    expect(page.field).toBe('field');
    expect(page.method()).toBe('method');
    expect(page.innerHTML).toBe('');
  });

  it('writes the data of the navigation when it is a plain object, over the parameters', async () => {
    const { router, outlet } = await start('/');
    await router.navigate('/users/1', { data: { id: 'data', tab: 'data', user: 'data' } });
    await flush();
    expect(pageOf(outlet).atConnection).toEqual({ id: 'data', tab: 'data', user: { name: '1' }, note: 'preloaded' });
    await router.navigate('/users/2', { data: ['id'] });
    await flush();
    expect(pageOf(outlet).id).toBe('2');
    await router.navigate('/users/3', { data: Object.assign(Object.create(null) as object, { tab: 'bare' }) });
    await flush();
    expect(pageOf(outlet).tab).toBe('bare');
  });

  it('writes the values that change into the element kept, and undefined into the ones gone', async () => {
    const { router, outlet } = await start('/users/1?tab=a');
    const page = pageOf(outlet);
    page.writes.length = 0;
    await router.navigate('/users/1?tab=b');
    await flush();
    expect(page.writes).toEqual([['tab', 'b']]);
    page.writes.length = 0;
    await router.navigate('/users/2');
    await flush();
    expect(pageOf(outlet)).toBe(page);
    expect(page.writes).toEqual([['id', '2'], ['user', { name: '2' }], ['tab', undefined]]);
    page.writes.length = 0;
    await router.navigate('/users/2#top');
    await flush();
    expect(page.writes).toEqual([]);
  });

  it('writes into a new element when forced', async () => {
    const { router, outlet } = await start('/users/1?tab=a');
    const page = pageOf(outlet);
    await router.navigate('/users/1?tab=a', { force: true });
    await flush();
    expect(pageOf(outlet)).not.toBe(page);
    expect(pageOf(outlet).atConnection).toEqual({ id: '1', tab: 'a', user: { name: '1' }, note: 'preloaded' });
  });

  it('writes into each element the parameters and the preloads of its route and its parents only', async () => {
    const { router, outlet } = await start('/org/x/item/t');
    const layout = pageOf(outlet);
    const child = pageOf(layout.shadowRoot!.firstElementChild!);
    expect(layout.atConnection).toEqual({ id: undefined, tab: undefined, user: 'parent', note: undefined });
    expect(child).toBeInstanceOf(ChildPage);
    expect(child.atConnection).toEqual({ id: undefined, tab: 't', user: 'parent', note: 'child' });
    await router.navigate('/org/x/item/u?note=query');
    await flush();
    expect(layout.note).toBe('query');
    expect(child.tab).toBe('u');
    expect(child.note).toBe('child');
  });

  it('writes into a component of core its inputs only', async () => {
    const { router, outlet } = await start('/component/1?tab=a&tabName=b');
    expect(pageOf(outlet).atConnection).toEqual({ id: '1', tab: 'a', user: undefined, note: undefined });
    await router.navigate('/bare/1?tab=a');
    await flush();
    expect(pageOf(outlet).writes).toEqual([]);
  });

  it('shows nothing for a route without element', async () => {
    const { router, outlet } = await start('/users/1');
    await router.navigate('/empty?tab=a');
    await flush();
    expect(outlet.children.length).toBe(0);
    await router.navigate('/empty?tab=b');
    await flush();
    expect(outlet.children.length).toBe(0);
  });

  it('stops following the values once removed, and writes the ones changed meanwhile at its next connection', async () => {
    const { router, outlet } = await start('/users/1?tab=a');
    const page = pageOf(outlet);
    outlet.remove();
    await router.navigate('/users/1?tab=b');
    await flush();
    expect(page.tab).toBe('a');
    document.body.append(outlet);
    expect(pageOf(outlet)).toBe(page);
    expect(page.tab).toBe('b');
  });
});
