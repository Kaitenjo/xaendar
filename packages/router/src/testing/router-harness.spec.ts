// @vitest-environment happy-dom
import { DIToken, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RouterOutlet } from '../elements/router-outlet/router-outlet.element';
import { withBases } from '../features/bases/bases.feature';
import { withGuards } from '../features/guards/guards.feature';
import { Router } from '../models/router/router.model';
import type { CanActivate } from '../types/guard.type';
import type { Route } from '../types/route.type';
import { switchBase } from '../utils/switch-base/switch-base.utils';
import { guardContext, preloadParent, startRouter } from './index';

const ORIGIN = location.origin;
const SESSION = new DIToken<{ user: string | null }>('session');

class HomePage extends HTMLElement {}
class AccountPage extends HTMLElement {}
class LoginPage extends HTMLElement {}
class MovedPage extends HTMLElement {
  public connectedCallback(): void {
    void inject(document, Router).navigate('/lazy');
  }
}

const signedIn: CanActivate = ({ inject: read, url }) => read(SESSION).user !== null || `/login?from=${encodeURIComponent(url)}`;
const routes: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'account', component: AccountPage, canActivate: [signedIn] },
  { path: 'login', load: () => Promise.resolve(LoginPage) }
];

beforeAll(() => {
  loadSignals();
  customElements.define('harness-home-page', HomePage);
  customElements.define('harness-account-page', AccountPage);
  customElements.define('harness-login-page', LoginPage);
  customElements.define('harness-moved-page', MovedPage);
});

afterEach(() => {
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  document.body.replaceChildren();
});

describe('startRouter()', () => {
  it('starts the router on the URL with the features and the providers given, and shows the page in an outlet', async () => {
    using app = await startRouter(routes, { url: '/account?tab=a', state: { step: 1 }, features: [withGuards()], providers: [{ token: SESSION, value: { user: 'ada' } }] });

    expect(app.router).toBe(inject(document, Router));
    expect(app.router.url()).toBe('/account?tab=a');
    expect(app.router.data()).toEqual({ step: 1 });
    expect(app.navigation.currentEntry.url).toBe(`${ORIGIN}/account?tab=a`);
    expect(app.outlet).toBeInstanceOf(RouterOutlet);
    expect(app.outlet.parentNode).toBe(document.body);
    expect(app.page()).toBeInstanceOf(AccountPage);
  });

  it('starts under the base given, and puts back the one of the document, changed or not', async () => {
    {
      using app = await startRouter(routes, { base: '/en/', features: [withBases({ en: '/en/', it: '/it/' })] });
      expect(app.navigation.currentEntry.url).toBe(`${ORIGIN}/en/`);
      expect(app.router.href('/login')).toBe('/en/login');
      await switchBase(app.router, 'it');
      expect(document.baseURI).toBe(`${ORIGIN}/it/`);
    }

    expect(document.querySelector('base')).toBeNull();
    const base = document.head.appendChild(document.createElement('base'));
    base.setAttribute('href', '/app/');
    {
      using app = await startRouter(routes, { base: '/en/', url: '/en/login', features: [withGuards()] });
      expect(app.router.path()).toBe('/login');
    }

    expect(base.getAttribute('href')).toBe('/app/');
    base.remove();
  });

  it('navigates and goes back, the page shown once each resolves', async () => {
    using app = await startRouter(routes, { features: [withGuards()] });
    expect(app.page()).toBeInstanceOf(HomePage);

    expect(await app.navigate('/login', { data: 1 })).toBe('done');
    expect(app.page<LoginPage>()).toBeInstanceOf(LoginPage);
    expect(app.router.data()).toBe(1);

    await app.back();
    expect(app.router.path()).toBe('/');
    expect(app.page()).toBeInstanceOf(HomePage);

    // nothing before the first entry
    await app.back();
    expect(app.page()).toBeInstanceOf(HomePage);

    // a navigation the spec starts itself
    await app.navigation.navigate(`${ORIGIN}/login`).finished;
    await app.settled();
    expect(app.page()).toBeInstanceOf(LoginPage);

    // no route, no page
    await app.navigate('/nowhere');
    expect(app.page()).toBeUndefined();
  });

  it('waits for a navigation the page started, its guards and lazy routes over, and for the one of the page it shows', async () => {
    const later = <Value>(value: Value): Promise<Value> => new Promise(resolve => setTimeout(resolve, 5, value));
    using app = await startRouter([
      ...routes,
      { path: 'lazy', load: () => later(AccountPage), canActivate: [() => later(true)] },
      { path: 'moved', component: MovedPage }
    ], { features: [withGuards()] });

    void app.router.navigate('/lazy');
    expect(app.router.navigating()?.path).toBe('/lazy');
    await app.settled();
    expect(app.router.navigating()).toBeNull();
    expect(app.page()).toBeInstanceOf(AccountPage);

    void app.router.navigate('/moved');
    await app.settled();
    expect(app.router.path()).toBe('/lazy');
    expect(app.page()).toBeInstanceOf(AccountPage);
  });

  it('waits for the navigation superseding the one in progress', async () => {
    const answers: ((allowed: boolean) => void)[] = [];
    const asked: CanActivate = () => new Promise<boolean>(resolve => answers.push(resolve));
    using app = await startRouter([...routes, { path: 'a', component: AccountPage, canActivate: [asked] }, { path: 'b', component: LoginPage, canActivate: [asked] }], { features: [withGuards()] });

    void app.router.navigate('/a');
    const settled = app.settled();
    void app.router.navigate('/b');
    await new Promise(resolve => setTimeout(resolve));
    answers.at(-1)!(true);
    await settled;
    expect(app.page()).toBeInstanceOf(LoginPage);
  });

  it('runs the guards of the first URL before resolving', async () => {
    using app = await startRouter(routes, { url: '/account', features: [withGuards()], providers: [{ token: SESSION, value: { user: null } }] });

    expect(app.router.url()).toBe('/login?from=%2Faccount');
    expect(app.page()).toBeInstanceOf(LoginPage);
  });

  it('removes its outlet, stops the root and puts back the navigation there was once disposed of', async () => {
    const before = {};
    (globalThis as { navigation?: unknown }).navigation = before;
    const app = await startRouter(routes, { features: [withGuards()] });
    const { outlet } = app;
    app[Symbol.dispose]();

    expect(outlet.isConnected).toBe(false);
    expect((globalThis as { navigation?: unknown }).navigation).toBe(before);
    delete (globalThis as { navigation?: unknown }).navigation;
    // the root is free for the next test
    {
      using next = await startRouter(routes, { url: '/login', features: [withGuards()] });
      expect(next.page()).toBeInstanceOf(LoginPage);
    }
    expect('navigation' in globalThis).toBe(false);
    expect(document.body.childNodes.length).toBe(0);
  });

  it('goes back without rejecting when a guard refuses the move, the page shown telling', async () => {
    using app = await startRouter([...routes, { path: 'kept', component: AccountPage, canDeactivate: [() => false] }], { features: [withGuards()] });
    await app.navigation.navigate(`${ORIGIN}/kept`).finished;
    await app.settled();

    await app.back();

    expect(app.router.path()).toBe('/kept');
    expect(app.page()).toBeInstanceOf(AccountPage);
  });

  it('leaves the root of another start as it is when it refuses a second one', async () => {
    using app = await startRouter(routes, { features: [withGuards()] });

    await expect(startRouter(routes)).rejects.toThrow('provideRoot()');

    expect(globalThis.navigation).toBe(app.navigation);
    expect(await app.navigate('/login')).toBe('done');
    expect(app.page()).toBeInstanceOf(LoginPage);
  });

  it('leaves nothing behind when the router fails to start', async () => {
    // a guard without withGuards()
    await expect(startRouter(routes, { url: '/account' })).rejects.toThrow(TypeError);
    expect('navigation' in globalThis).toBe(false);
    using app = await startRouter(routes, { features: [withGuards()] });
    expect(app.page()).toBeInstanceOf(HomePage);
  });
});

describe('guardContext()', () => {
  it('makes the context of a guard from its URL, with defaults for the rest', async () => {
    const context = guardContext({ url: '/account/7?tab=a&tab=b#bio' });

    expect(context).toMatchObject({ url: '/account/7?tab=a&tab=b#bio', path: '/account/7', params: {}, query: { tab: 'a' }, data: undefined, from: { url: '/', path: '/', params: {} }, navigationType: 'push', route: { path: 'account/7' }, request: undefined });
    expect(context.signal.aborted).toBe(false);
    expect(guardContext()).toMatchObject({ url: '/', path: '/', query: {}, route: { path: '' } });
    // the route guarded is the very one of the routes matched
    expect(context.matches).toEqual([context.route]);
    expect(context.matches[0]).toBe(context.route);
    expect(guardContext({ route: { path: 'x' }, matches: [] }).matches).toEqual([]);

    // the root of the document by default
    await provideRoot([{ token: SESSION, value: { user: 'ada' } }]);
    expect(signedIn(guardContext({ url: '/account' }))).toBe(true);
  });

  it('makes what a preload reads of the routes above it', async () => {
    expect(await preloadParent()()).toEqual({});
    expect(await preloadParent({ user: 'ada' })()).toEqual({ user: 'ada' });
  });

  it('takes what the spec gives instead', () => {
    const route: Route = { path: 'account', component: AccountPage };
    const request = new Request('http://localhost/account');
    const read = (() => ({ user: null })) as never;
    const context = guardContext({ url: 'account', params: { id: '7' }, data: 1, navigationType: 'initial', route, request, inject: read });

    expect(context).toMatchObject({ url: '/account', params: { id: '7' }, data: 1, navigationType: 'initial', route, request });
    expect(signedIn(context)).toBe('/login?from=%2Faccount');
  });
});
