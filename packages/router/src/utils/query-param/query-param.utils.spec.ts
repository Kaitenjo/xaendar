// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { provideRouter } from '../provide-router/provide-router.utils';
import { queryParam } from './query-param.utils';

const ORIGIN = location.origin;

class ListPage extends HTMLElement {}

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param path - The path, query and fragment shown.
 * @param routes - The routes.
 * @returns The router.
 */
async function start(path: string, routes: readonly Route[] = [{ path: 'list', component: ListPage }]): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes, withGuards()));
  return inject(document, Router);
}

/**
 * The paths of the history entries.
 *
 * @returns The paths, with their query and fragment.
 */
function entries(): string[] {
  return navigation.entries.map(entry => entry.url.slice(ORIGIN.length));
}

beforeAll(() => {
  loadSignals();
  customElements.define('query-param-list-page', ListPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
});

describe('queryParam()', () => {
  it('reads the parameter of the URL shown as a string, undefined without it', async () => {
    const router = await start('/list?q=tea');
    const search = queryParam(router, 'q');
    const sort = queryParam(router, 'sort');

    expect(search()).toBe('tea');
    expect(sort()).toBeUndefined();
  });

  it('parses the value once per change, gives the default without the parameter and notifies only when the value read changes', async () => {
    const router = await start('/list?page=2');
    const parse = vi.fn(Number);
    const page = queryParam(router, 'page', { parse, default: 1 });
    const runs = vi.fn();
    const watched = new Signal.Computed(() => {
      runs();
      return page();
    });
    // as the binding of a template: a computed nothing watches is evaluated again at each change of any state
    new Signal.subtle.Watcher(() => {}).watch(watched);

    expect(watched.get()).toBe(2);
    expect(watched.get()).toBe(2);
    expect(parse).toHaveBeenCalledTimes(1);

    await router.navigate('/list?page=2&sort=price');
    expect(watched.get()).toBe(2);
    expect(runs).toHaveBeenCalledTimes(1);

    await router.navigate('/list');
    expect(watched.get()).toBe(1);
    expect(runs).toHaveBeenCalledTimes(2);
  });

  it('writes the parameters set in one task in one navigation replacing the entry, the rest of the query and the fragment kept, the scroll left as it is', async () => {
    const router = await start('/list?view=grid#results');
    const search = queryParam(router, 'q');
    const page = queryParam(router, 'page', { parse: Number, serialize: value => `${value}`, default: 1 });
    const listener = vi.fn();
    navigation.addEventListener('navigate', listener);

    const first = search.set('green tea');
    const second = page.set(3);

    expect(first).toBe(second);
    expect(search()).toBeUndefined();
    expect(await first).toBe('done');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(entries()).toEqual(['/list?view=grid&q=green+tea&page=3#results']);
    expect(search()).toBe('green tea');
    expect(page()).toBe(3);
    expect(navigation.scrolls).toEqual([]);
  });

  it('removes a parameter set to its default, to null or to undefined', async () => {
    const router = await start('/list?page=4&q=tea&sort=price');
    const page = queryParam(router, 'page', { parse: Number, default: 1 });
    const search = queryParam(router, 'q');
    const sort = queryParam(router, 'sort', { default: 'name' });

    void page.set(1);
    void search.set(null);
    await sort.set(undefined);

    expect(entries()).toEqual(['/list']);
    expect(page()).toBe(1);
    expect(sort()).toBe('name');
  });

  it('adds an entry and scrolls as a navigation does when one of the parameters written asks for it', async () => {
    const router = await start('/list');
    const page = queryParam(router, 'page', { parse: Number, default: 1, history: 'push', scroll: 'auto' });
    const search = queryParam(router, 'q');

    void search.set('tea');
    await page.set(2);

    expect(entries()).toEqual(['/list', '/list?q=tea&page=2']);
    expect(navigation.scrolls).toEqual([`${ORIGIN}/list?q=tea&page=2`]);

    await search.set('mate');
    expect(entries()).toEqual(['/list', '/list?page=2&q=mate']);
  });

  it('updates from the value set earlier in the same task, else from the one of the URL', async () => {
    const router = await start('/list?page=2');
    const page = queryParam(router, 'page', { parse: Number, default: 1 });
    const tags = queryParam(router, 'tags', { parse: value => value.split(','), serialize: value => value.join(',') });

    void page.update(value => value + 1);
    void page.update(value => value + 1);
    void page.set(1);
    void page.update(value => value + 4);
    await tags.update(value => [...value ?? [], 'new']);

    expect(entries()).toEqual(['/list?page=5&tags=new']);
    expect(tags()).toEqual(['new']);
  });

  it('answers the outcome of its navigation, the same URL included, the preloads depending on another parameter left alone', async () => {
    const list = vi.fn(() => 1);
    const router = await start('/list?q=tea', [{ path: 'list', component: ListPage, preload: { list }, preloadOn: ['page'] }]);
    const search = queryParam(router, 'q');
    const page = queryParam(router, 'page', { parse: Number, default: 1 });

    expect(await search.set('tea')).toBe('same-url');
    expect(await search.set('mate')).toBe('done');
    expect(search()).toBe('mate');
    expect(list).toHaveBeenCalledTimes(1);

    await page.set(2);
    expect(list).toHaveBeenCalledTimes(2);
  });
});
