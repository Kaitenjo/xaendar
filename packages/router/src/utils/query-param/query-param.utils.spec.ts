// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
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

  describe('written many times a second', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Counts the navigations asked of the browser.
     *
     * @returns Their URLs, filled as they are asked for.
     */
    const asked = (): string[] => {
      const urls: string[] = [];
      navigation.addEventListener('navigate', event => urls.push((event as NavigateEvent).destination.url.slice(ORIGIN.length)));
      return urls;
    };

    it('navigates at once, then once every 60 ms with the last values', async () => {
      const router = await start('/list');
      const price = queryParam(router, 'price', { parse: Number, default: 0 });
      const search = queryParam(router, 'q');
      const urls = asked();

      expect(await price.set(1)).toBe('done');
      const waiting = [price.set(2)];
      await vi.advanceTimersByTimeAsync(30);
      waiting.push(search.set('tea'), price.update(value => value + 1));
      expect(new Set(waiting).size).toBe(1);
      await vi.advanceTimersByTimeAsync(29);
      expect(urls).toEqual(['/list?price=1']);
      await vi.advanceTimersByTimeAsync(1);

      expect(await waiting[0]).toBe('done');
      expect(urls).toEqual(['/list?price=1', '/list?price=3&q=tea']);
      expect(price()).toBe(3);
      await vi.advanceTimersByTimeAsync(60);
      expect(await price.set(4)).toBe('done');
    });

    it('asks half as often for one the router holds, which the browser is asked for twice', async () => {
      const router = await start('/list', [{ path: 'list', component: ListPage, preload: { list: () => Promise.resolve(1) }, preloadOn: true }]);
      const price = queryParam(router, 'price', { parse: Number });
      const urls = asked();

      expect(await price.set(1)).toBe('done');
      expect(urls).toHaveLength(2);
      const waiting = price.set(2);
      await vi.advanceTimersByTimeAsync(119);
      expect(urls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(await waiting).toBe('done');
    });

    it('adds an entry at once, with the writes waiting', async () => {
      const router = await start('/list');
      const price = queryParam(router, 'price', { parse: Number });
      const page = queryParam(router, 'page', { parse: Number, default: 1, history: 'push' });

      await price.set(1);
      const waiting = price.set(2);
      await Promise.resolve();
      expect(await page.set(2)).toBe('done');
      expect(await waiting).toBe('done');
      expect(entries()).toEqual(['/list?price=1', '/list?price=2&page=2']);
      expect(await page.set(3)).toBe('done');
      expect(vi.getTimerCount()).toBe(0);
    });

    it('drops a write waiting when the page changes, or with the router', async () => {
      let allowed: boolean | Promise<boolean> = true;
      const router = await start('/list', [{ path: 'list', component: ListPage, canActivate: [() => allowed] }, { path: 'other', component: ListPage }]);
      const price = queryParam(router, 'price', { parse: Number });

      await price.set(1);
      const left = price.set(2);
      await router.navigate('/other');
      await vi.advanceTimersByTimeAsync(60);
      expect(await left).toBe('cancelled');
      expect(router.url()).toBe('/other');

      // the page they were written on is asked for again, another one still shown
      await router.navigate('/list');
      await vi.advanceTimersByTimeAsync(60);
      await price.set(5);
      const waiting = price.set(6);
      await Promise.resolve();
      await router.navigate('/other');
      const guard = Promise.withResolvers<boolean>();
      allowed = guard.promise;
      const returning = router.navigate('/list');
      await vi.advanceTimersByTimeAsync(60);
      expect(await waiting).toBe('cancelled');
      guard.resolve(true);
      expect(await returning).toBe('done');
      expect(router.url()).toBe('/list');

      await price.set(3);
      const orphan = price.set(4);
      await Promise.resolve();
      router[Symbol.dispose]();
      await vi.advanceTimersByTimeAsync(60);
      expect(await orphan).toBe('cancelled');
    });

    it('never mixes the writes waiting of the page left with the ones of the page shown', async () => {
      const router = await start('/list', [{ path: 'list', component: ListPage }, { path: 'other', component: ListPage }]);
      const price = queryParam(router, 'price', { parse: Number, default: 0 });
      const search = queryParam(router, 'q');

      await price.set(1);
      const left = price.set(2);
      await Promise.resolve();
      await router.navigate('/other');
      const written = price.update(value => value + 10);
      void search.set('tea');
      await vi.advanceTimersByTimeAsync(60);

      expect(await left).toBe('cancelled');
      expect(await written).toBe('done');
      expect(router.url()).toBe('/other?price=10&q=tea');
      expect(vi.getTimerCount()).toBe(0);
    });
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

  it('writes the parameters of the first page while it loads', async () => {
    let load!: (component: CustomElementConstructor) => void;
    const starting = start('/list?page=2', [{ path: 'list', load: () => new Promise(resolve => load = resolve) }]);
    const router = inject(document, Router);
    const first = queryParam(router, 'q').set('tea');
    await vi.waitFor(() => expect(entries()).toEqual(['/list?page=2&q=tea']));
    const second = queryParam(router, 'sort').set('name');
    await vi.waitFor(() => expect(entries()).toEqual(['/list?page=2&q=tea&sort=name']));
    load(ListPage);
    expect(await Promise.all([first, second])).toEqual(['cancelled', 'done']);
    await starting;
    expect(router.url()).toBe('/list?page=2&q=tea&sort=name');
  });

  it('starts from the URL of the first page while it loads, the writes of a task making one navigation', async () => {
    let load!: (component: CustomElementConstructor) => void;
    const starting = start('/list?page=2', [{ path: 'list', load: () => new Promise(resolve => load = resolve) }]);
    const router = inject(document, Router);
    const navigate = vi.spyOn(router, 'navigate');
    const page = queryParam(router, 'page', { parse: Number, default: 1 });
    const answers = [page.update(value => value + 1), queryParam(router, 'q').set('tea'), page.update(value => value + 1)];
    await vi.waitFor(() => expect(entries()).toEqual(['/list?page=4&q=tea']));
    expect(navigate).toHaveBeenCalledOnce();
    load(ListPage);
    expect(await Promise.all(answers)).toEqual(['done', 'done', 'done']);
    await starting;
    expect(page()).toBe(4);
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
