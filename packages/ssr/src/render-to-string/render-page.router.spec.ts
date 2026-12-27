import type { RenderedPage } from '@xaendar/common';
import type { ContextCache } from '@xaendar/compiler';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ServerRenderFunction } from '../types/server-render-function.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { inject, provideRoot } = await import('@xaendar/di');
// the outlet extends the `HTMLElement` of the server DOM: imported once it is installed, as an entry of the server does
const { defineRouterOutlet, provideRouter, withHead, withPreloads, withRouteProviders, withTitle } = await import('@xaendar/router');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { CustomElement } = core;
const { _defineServerRender } = ssr;

/**
 * Compiles a template for the server declaring `<xd-router-outlet>` among the custom elements of other libraries, and
 * evaluates its code, the imports of the runtime helpers given as parameters.
 *
 * @param source - The template.
 * @returns The render function.
 */
async function compile(source: string): Promise<ServerRenderFunction> {
  const code = await compileServer(source, { signals: [], shadowingMembers: [], customElements: ['xd-router-outlet'], templateDir: '/', cache: {} as ContextCache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers)) as ServerRenderFunction;
}

/**
 * Renders a page, leaving out the script of the event contract.
 *
 * @param url - The URL of the request.
 * @returns The page.
 */
async function render(url: string): Promise<RenderedPage> {
  const page = await ssr.renderPage(AppElement, undefined, { url });
  return { ...page, html: page.html.replace(/<script>\(.*?<\/script>/s, '') };
}

class AppElement extends CustomElement { }
class LayoutElement extends CustomElement { }
class UsersElement extends CustomElement { }
class UserElement extends CustomElement { }
class MissingElement extends CustomElement { }

/**
 * A value of the route `shop`, one per page rendered.
 */
class ShopStore {
  public static readonly created: ShopStore[] = [];
  public readonly id = ShopStore.created.push(this);
  public disposed = false;

  public [Symbol.dispose](): void {
    this.disposed = true;
  }
}

class ShopElement extends CustomElement {
  public store = 0;

  public onInit(): void {
    this.store = inject(this, ShopStore).id;
  }
}
customElements.define('shop-page', ShopElement);
customElements.define('app-root', AppElement);
customElements.define('admin-layout', LayoutElement);
customElements.define('users-page', UsersElement);
customElements.define('user-page', UserElement);
customElements.define('missing-page', MissingElement);

beforeAll(async () => {
  _defineServerRender(AppElement, await compile('<nav>Menu</nav><xd-router-outlet></xd-router-outlet>'));
  _defineServerRender(LayoutElement, await compile('<h1>Admin</h1><xd-router-outlet></xd-router-outlet>'));
  _defineServerRender(UsersElement, await compile('<p>Users</p>'));
  _defineServerRender(UserElement, await compile('<p>User</p>'));
  _defineServerRender(MissingElement, await compile('<p>Missing</p>'));
  _defineServerRender(ShopElement, await compile('<p>Store { store }</p>'));
  defineRouterOutlet();
  await provideRoot(provideRouter([
    { path: 'admin', component: LayoutElement, title: 'Admin', children: [
      { path: 'users', component: UsersElement, title: 'Users', preload: { count: () => Promise.resolve(3) } },
      { path: 'users/:id', load: () => Promise.resolve(UserElement), title: ({ params }) => `User ${params.id}` }
    ] },
    { path: 'shop', component: ShopElement, providers: [ShopStore], preload: { store: ({ inject }) => inject(ShopStore).id } },
    { path: 'old', redirectTo: '/admin/users' },
    { path: '**', component: MissingElement, status: 404 }
  ], withPreloads(), withRouteProviders(), withTitle(title => `${title} · Shop`), withHead(({ path, title }) => ({ lang: 'en', links: [{ rel: 'canonical', href: `https://shop.example${path}` }], meta: [{ property: 'og:title', content: title ?? 'Shop' }] }))));
});

describe('renderPage with @xaendar/router', () => {
  it('writes the element of each route in the outlet of its depth, with the status and the title of the route', async () => {
    const page = await render('/admin/users/7');

    expect(page.html).toBe('<app-root><template shadowrootmode="open"><nav>Menu</nav><xd-router-outlet><admin-layout><template shadowrootmode="open"><h1>Admin</h1><xd-router-outlet><user-page><template shadowrootmode="open"><p>User</p></template></user-page></xd-router-outlet></template></admin-layout></xd-router-outlet></template></app-root><script type="application/json" data-xd-state>{"xaendar.router":{"base":"/","path":"/admin/users/7","search":"","records":[0,1],"preloads":[null,null]}}</script>');
    expect(page).toMatchObject({ status: 200, title: 'User 7 · Shop', lang: 'en', links: [{ rel: 'canonical', href: 'https://shop.example/admin/users/7' }], meta: [{ property: 'og:title', content: 'User 7' }] });
  });

  it('renders each page with its own router, an outlet without route left empty', async () => {
    const [users, admin] = await Promise.all([render('/admin/users'), render('/admin')]);

    expect(users.html).toContain('<users-page>');
    expect(users.title).toBe('Users · Shop');
    expect(admin.html).toContain('<h1>Admin</h1><xd-router-outlet></xd-router-outlet>');
    expect(admin.title).toBe('Admin · Shop');
  });

  it('answers the status of a route not found and the redirect of a route, rendering no route', async () => {
    const missing = await render('/nowhere');
    expect(missing.html).toContain('<xd-router-outlet><missing-page>');
    expect(missing.status).toBe(404);

    const redirected = await render('/old?from=menu');
    expect(redirected).toMatchObject({ status: 302, location: '/admin/users?from=menu' });
    expect(redirected.html).toContain('<nav>Menu</nav><xd-router-outlet></xd-router-outlet>');
  });

  it('gives the page of a route and its preloads the values of the route, disposed of with the page', async () => {
    const pages = await Promise.all([render('/shop'), render('/shop')]);
    // the page and the preload of a request read the same value, each request its own
    const stores = pages.map(({ html }) => {
      const [, shown, preloaded] = /<p>Store <!---->(\d)<\/p>.*"preloads":\[\{"store":(\d)\}\]/s.exec(html)!;
      expect(shown).toBe(preloaded);
      return shown;
    });

    expect(stores.sort()).toEqual(['1', '2']);
    expect(ShopStore.created.map(store => store.disposed)).toEqual([true, true]);
  });

  it('writes the routes and the values preloaded into the transfer state of the page', async () => {
    const { html } = await ssr.renderPage(AppElement, undefined, { url: '/admin/users' });

    expect(html).toContain('<script type="application/json" data-xd-state>{"xaendar.router":{"base":"/","path":"/admin/users","search":"","records":[0,0],"preloads":[null,{"count":3}]}}</script>');
  });
});
