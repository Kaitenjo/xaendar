// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FakeNavigation } from '../../testing/fake-navigation';
import type { Route } from '../../types/route.type';
import type { RouterOptions } from '../../types/router-options.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage, title: 'Home' },
  { path: 'users', title: 'Users', children: [
    { path: '', component: UserPage },
    { path: ':id', component: UserPage, preload: { name: ({ params }) => `User ${params.id}` },
      title: ({ params, query, preloaded }) => `${String(preloaded.name)} (${params.id}) ${query.tab ?? 'profile'}` }
  ] },
  { path: 'untitled', component: UserPage },
  { path: 'broken', component: UserPage, title: 'Broken', errorComponent: ErrorPage, canActivate: [() => { throw new Error('down'); }] }
];

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param path - The path, query and fragment shown.
 * @param options - The options of the router.
 * @returns The router.
 */
async function start(path = '/', options?: RouterOptions): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(ROUTES, options));
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('title-home-page', HomePage);
  customElements.define('title-user-page', UserPage);
  customElements.define('title-error-page', ErrorPage);
});

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('Router titles', () => {
  it('writes the title of the first URL to the document', async () => {
    const router = await start();
    expect(router.title()).toBe('Home');
    expect(document.title).toBe('Home');
  });

  it('takes the title of the innermost route declaring one', async () => {
    const router = await start();
    await router.navigate('/users');
    expect(router.title()).toBe('Users');
    expect(document.title).toBe('Users');
  });

  it('calls a title function with the parameters, the query and the values preloaded, again when they change', async () => {
    const router = await start();
    await router.navigate('/users/42');
    expect(router.title()).toBe('User 42 (42) profile');
    await router.navigate('?tab=posts');
    expect(document.title).toBe('User 42 (42) posts');
  });

  it('leaves the document title as it is without a title, or while an error page is shown', async () => {
    const router = await start();
    await router.navigate('/untitled');
    expect(router.title()).toBeUndefined();
    expect(document.title).toBe('Home');
    await router.navigate('/broken');
    expect(router.error()).toBeInstanceOf(Error);
    expect(router.title()).toBeUndefined();
    expect(document.title).toBe('Home');
  });

  it('makes the document title with the title option, announcing it', async () => {
    const router = await start('/', { title: title => `${title} · Shop` });
    expect(document.title).toBe('Home · Shop');
    await router.navigate('/users');
    expect(router.title()).toBe('Users');
    expect(document.title).toBe('Users · Shop');
    expect(document.body.querySelector('[aria-live]')?.textContent).toBe('Users · Shop');
  });
});
