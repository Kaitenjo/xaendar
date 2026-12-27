// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { QueryParam } from '../../types/query-param.type';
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
  await provideRoot(provideRouter(routes, withPreloads()));
  return inject(document, Router);
}

/**
 * The paths of the history entries.
 *
 * @returns The paths, with their query and fragment.
 */
function entries(): string[] {
  return navigation.history.map(entry => entry.url.slice(ORIGIN.length));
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

  it('asks for an entry or the scroll only for a parameter whose value changes', async () => {
    const router = await start('/list?page=2');
    const search = queryParam(router, 'q', { default: '' });
    const page = queryParam(router, 'page', { parse: Number, default: 1, history: 'push', scroll: 'auto' });

    // the page changes with the search: an entry
    search.set('t');
    await page.set(1);
    expect(entries()).toEqual(['/list?page=2', '/list?q=t']);

    // on the first page already: the typing replaces
    search.set('te');
    await page.set(1);
    expect(entries()).toEqual(['/list?page=2', '/list?q=te']);
    expect(navigation.intercepted).toMatchObject({ scroll: 'manual' });
    expect(navigation.scrolls).toHaveLength(1);
  });

  it('keeps what a navigation still loading writes, and its entry', async () => {
    const loads: PromiseWithResolvers<number>[] = [];
    const list = vi.fn(() => {
      loads.push(Promise.withResolvers());
      return loads.at(-1)!.promise;
    });
    const starting = start('/list#top', [{ path: 'list', component: ListPage, preload: { list }, preloadOn: true }]);
    await vi.waitFor(() => expect(loads).toHaveLength(1));
    loads[0].resolve(1);
    const router = await starting;
    const page = queryParam(router, 'page', { parse: Number, default: 1, history: 'push' });
    const search = queryParam(router, 'q');

    const first = page.update(value => value + 1);
    await vi.waitFor(() => expect(loads).toHaveLength(2));
    // from the page asked for, not from the one shown
    const second = page.update(value => value + 1);
    await vi.waitFor(() => expect(loads).toHaveLength(3));
    const third = search.set('tea');
    await vi.waitFor(() => expect(loads).toHaveLength(4));
    expect(page()).toBe(1);
    loads[3].resolve(4);

    expect(await Promise.all([first, second, third])).toEqual(['cancelled', 'cancelled', 'done']);
    expect(entries()).toEqual(['/list#top', '/list?page=3&q=tea#top']);
    expect([page(), search()]).toEqual([3, 'tea']);
  });

  it('writes in an effect without making it depend on the query', async () => {
    const router = await start('/list?page=2&constructor=1');
    const page = queryParam(router, 'page', { parse: Number, default: 1 });
    const odd = queryParam(router, 'constructor', { parse: Number });
    const writing = new Signal.Computed(() => {
      void page.set(3);
      void page.update(value => value + 1);
      // named as a member of every object
      void odd.update(value => value! + 1);
    });
    const notified = vi.fn();
    const watcher = new Signal.subtle.Watcher(notified);
    watcher.watch(writing);
    writing.get();
    await vi.waitFor(() => expect(entries()).toEqual(['/list?page=4&constructor=2']));

    expect(notified).not.toHaveBeenCalled();
  });

  it('never takes the reader back to a page being left, and tells a router that cannot navigate', async () => {
    class OtherPage extends HTMLElement {}
    customElements.define('query-param-other-page', OtherPage);
    const router = await start('/list', [{ path: 'list', component: ListPage }, { path: 'other', load: () => new Promise(resolve => setTimeout(resolve, 5, OtherPage)) }]);
    const search = queryParam(router, 'q');

    // a link clicked while a field still writes
    const leaving = router.navigate('/other');
    expect(await search.set('tea')).toBe('cancelled');
    expect(await leaving).toBe('done');
    expect(router.url()).toBe('/other');
    expect(entries()).toEqual(['/list', '/other']);

    router[Symbol.dispose]();
    await expect(search.set('tea')).rejects.toThrow(TypeError);
  });

  it('types the value after the options that read it', async () => {
    const router = await start('/list');

    expectTypeOf(queryParam(router, 'q')).toEqualTypeOf<QueryParam<string | undefined>>();
    expectTypeOf(queryParam(router, 'q', { history: 'push' })).toEqualTypeOf<QueryParam<string | undefined>>();
    expectTypeOf(queryParam(router, 'q', { default: '' })).toEqualTypeOf<QueryParam<string>>();
    expectTypeOf(queryParam(router, 'page', { parse: Number })).toEqualTypeOf<QueryParam<number | undefined>>();
    expectTypeOf(queryParam(router, 'page', { parse: Number, default: 1 })).toEqualTypeOf<QueryParam<number>>();
    // @ts-expect-error a default that is no string is never read back without `parse`
    queryParam(router, 'page', { default: 1 });
  });
});
