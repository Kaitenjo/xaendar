// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { withGuards } from '../../features/guards/guards.feature';
import { withAnnouncer } from '../../features/announcer/announcer.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import type { RouterFeature } from '../../types/router-feature.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { RELOADS, Router } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

const ROUTES: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'users/:id', component: UserPage },
  { path: 'private', component: UserPage, canActivate: [() => false] },
  { path: 'old', redirectTo: '/users/1' },
  // a page setting the title of the document itself, once loaded
  { path: 'titled', load: async () => (document.title = 'Titled by the page', UserPage) },
  { path: 'flaky', component: UserPage, errorComponent: HomePage, preload: { value: () => {
    if (flaky) {
      throw new Error('down');
    }

    return 1;
  } } }
];

/**
 * Whether the preload of the route `flaky` throws.
 */
let flaky = false;

let navigation: FakeNavigation;

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param path - The path, query and fragment shown.
 * @param options - The options of the router.
 * @param routes - The routes.
 * @returns The router.
 */
async function start(path = '/', features: readonly RouterFeature[] = [withAnnouncer()], routes = ROUTES): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes, withPreloads(), ...features));
  return inject(document, Router);
}

/**
 * Waits for the promises and the tasks queued to run.
 *
 * @returns A promise fulfilled once they ran.
 */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * The live region announcing the pages.
 *
 * @returns It, `null` for none.
 */
function announcer(): HTMLElement | null {
  return document.body.querySelector('[aria-live]');
}

/**
 * Appends an element holding another in its open shadow root, itself holding an element with an `id` in its own.
 *
 * @param id - The `id`.
 * @returns The element with the `id`.
 */
function deepTarget(id: string): HTMLElement {
  const outer = document.createElement('div');
  const inner = document.createElement('div');
  outer.attachShadow({ mode: 'open' }).append(document.createElement('span'), inner);
  const target = document.createElement('p');
  target.id = id;
  inner.attachShadow({ mode: 'open' }).append(target);
  document.body.append(outer);
  return target;
}

beforeAll(() => {
  loadSignals();
  customElements.define('scroll-home-page', HomePage);
  customElements.define('scroll-user-page', UserPage);
});

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.restoreAllMocks();
});

describe('Router scroll and announcements', () => {
  it('scrolls by hand once the page is shown, the browser going to the top', async () => {
    const router = await start();
    await router.navigate('/users/1');
    expect(navigation.intercepted?.scroll).toBe('manual');
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1`]);
  });

  it('scrolls to the element of a fragment, in the open shadow roots too', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start();
    const deep = deepTarget('bio');
    const light = document.createElement('h2');
    light.id = 'top section';
    document.body.append(light);
    await router.navigate('#bio');
    expect(scrollIntoView.mock.contexts).toEqual([deep]);
    await router.navigate('/users/1#top%20section');
    expect(scrollIntoView.mock.contexts).toEqual([deep, light]);
    // the browser asked first: it alone sets `:target`
    expect(navigation.scrolls).toEqual([`${ORIGIN}/#bio`, `${ORIGIN}/users/1#top%20section`]);
  });

  it('goes to a form with fields named as its members, and past it, which the browser gives in place of them', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start();
    const form = document.createElement('form');
    form.id = 'filters';
    for (const name of ['matches', 'scrollIntoView', 'focus', 'hasAttribute', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: form.appendChild(document.createElement('input')) });
    }

    document.body.append(form);
    const deep = deepTarget('bio');
    expect(await router.navigate('#filters')).toBe('done');
    expect(document.activeElement).toBe(form);
    expect(await router.navigate('#bio')).toBe('done');
    expect(scrollIntoView.mock.contexts).toEqual([form, deep]);
  });

  it('goes to the fragment shown again, for a link and `navigate`, adding no entry', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start('/users/1');
    const deep = deepTarget('bio');
    const follow = (path: string): Promise<unknown> => navigation.dispatch(ORIGIN + path, { navigationType: 'replace', sourceElement: document.createElement('a') }).finished!;
    await router.navigate('#bio');
    const { hash, matches } = router;
    const shown = matches();
    const reloads = router[RELOADS]();

    await follow('/users/1#bio');
    expect(await router.navigate('#bio')).toBe('done');
    expect(scrollIntoView.mock.contexts).toEqual([deep, deep, deep]);
    // the page stays as it is
    expect(hash()).toBe('bio');
    expect(matches()).toBe(shown);
    expect(router[RELOADS]()).toBe(reloads);

    // WebKit asks for another entry
    navigation.dispatch(`${ORIGIN}/users/1#bio`, { navigationType: 'push', sourceElement: document.createElement('a') });
    await flush();
    expect(scrollIntoView).toHaveBeenCalledTimes(4);
    expect(navigation.history.length).toBe(2);

    // the top of the page
    await router.navigate('/users/1#');
    navigation.scrolls.length = 0;
    await follow('/users/1#');
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1#`]);
    expect(navigation.history.map(({ url }) => url.slice(ORIGIN.length))).toEqual(['/users/1', '/users/1#bio', '/users/1#']);

    // without a fragment there is nowhere to go
    await router.navigate('/users/2');
    navigation.scrolls.length = 0;
    await expect(follow('/users/2')).rejects.toThrow('Prevented');
    expect(navigation.scrolls).toEqual([]);
  });

  it('gives the focus to the element of a fragment, by hand where the browser did not', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start();
    const link = document.createElement('a');
    link.href = '#bio';
    const main = document.createElement('main');
    main.id = 'main';
    document.body.append(link, main);
    const deep = deepTarget('bio');

    link.focus();
    await router.navigate('#bio');
    expect(navigation.intercepted!.focusReset).toBe('manual');
    expect((deep.getRootNode() as ShadowRoot).activeElement).toBe(deep);
    expect(deep.getAttribute('tabindex')).toBe('-1');

    // no `:target` in happy-dom, as in Firefox after the first fragment
    link.focus();
    await router.navigate('/users/1#main');
    expect(document.activeElement).toBe(main);

    // the browser went to it, a `main` that takes no focus: it only takes it away from the link
    main.removeAttribute('tabindex');
    main.blur();
    const matches = vi.spyOn(main, 'matches').mockReturnValue(true);
    await router.navigate('#main', { force: true });
    expect(matches).toHaveBeenCalledWith(':target');
    expect(document.activeElement).toBe(document.body);
    expect(main.hasAttribute('tabindex')).toBe(false);

    // Firefox again, `:target` left from the first time
    link.focus();
    await router.navigate('#main', { force: true });
    expect(document.activeElement).toBe(main);
  });

  it('gives the focus to the first element with autofocus that takes it, in the open shadow roots too, unless the page has it', async () => {
    const router = await start();
    const link = document.body.appendChild(document.createElement('a'));
    link.href = '/users/1';
    // as in a closed dialog
    const hidden = document.body.appendChild(document.createElement('button'));
    hidden.setAttribute('autofocus', '');
    hidden.focus = () => undefined;
    const field = deepTarget('field');
    field.setAttribute('autofocus', '');
    const root = field.getRootNode() as ShadowRoot;
    const focused = vi.spyOn(field, 'focus');

    link.focus();
    await router.navigate('/users/1');
    expect(navigation.intercepted!.focusReset).toBeUndefined();
    expect(root.activeElement).toBe(field);

    // the field that has it already keeps it
    await router.navigate('/users/2');
    expect(root.activeElement).toBe(field);

    // out of view, it is scrolled to unless the scroll is kept or restored
    await router.navigate('/users/1', { scroll: 'preserve' });
    await navigation.reload().finished;
    await navigation.traverse(0).finished;
    expect(focused.mock.calls).toEqual([false, false, true, true, true].map(preventScroll => [{ preventScroll }]));
    await router.navigate('/users/2');

    // the page stays: the focus too
    link.focus();
    await router.navigate('?tab=posts');
    expect(document.activeElement).toBe(link);

    // the page took it as it was shown
    const own = document.body.appendChild(document.createElement('input'));
    const focus = (): void => own.focus();
    navigation.addEventListener('navigate', () => queueMicrotask(focus), { once: true });
    await router.navigate('/');
    expect(document.activeElement).toBe(own);

    // a fragment of another page no element has: the link followed never keeps the focus
    link.focus();
    await router.navigate('/users/1#missing');
    expect(root.activeElement).toBe(field);
    field.removeAttribute('autofocus');
    link.focus();
    await router.navigate('/#missing');
    expect(navigation.intercepted!.focusReset).toBe('manual');
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps the scroll position with scroll: preserve, guarded or not, a fragment included', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start();
    deepTarget('bio');
    expect(await router.navigate('/users/1#bio', { scroll: 'preserve' })).toBe('done');
    expect(await router.navigate('/old', { scroll: 'preserve' })).toBe('redirected');
    expect(router.path()).toBe('/users/1');
    expect(await router.navigate('/users/2', { scroll: 'auto' })).toBe('done');
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/2`]);
  });

  it('leaves to the browser a fragment no element has, or written with an invalid encoding', async () => {
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    const router = await start();
    const odd = document.createElement('p');
    odd.id = '%E0';
    document.body.append(odd);
    await router.navigate('#missing');
    await router.navigate('#%E0');
    expect(navigation.scrolls).toEqual([`${ORIGIN}/#missing`, `${ORIGIN}/#%E0`]);
    expect(scrollIntoView.mock.contexts).toEqual([odd]);
  });

  it('leaves the focus where it is while the page stays, to the browser otherwise', async () => {
    const router = await start('/users/1');
    const reset = (): unknown => navigation.intercepted!.focusReset;

    await router.navigate('?tab=posts');
    expect(reset()).toBe('manual');
    await navigation.traverse(0);
    expect(reset()).toBe('manual');
    await router.navigate('#bio');
    expect(reset()).toBe('manual');
    await router.navigate('?q=a');
    expect(reset()).toBe('manual');
    // the elements are created again
    await router.navigate('/users/1?q=a', { force: true });
    expect(reset()).toBeUndefined();
    await navigation.reload().finished;
    expect(reset()).toBeUndefined();
    await router.navigate('/users/2');
    expect(reset()).toBeUndefined();

    flaky = true;
    await router.navigate('/flaky');
    await router.navigate('/flaky?again');
    expect(reset()).toBeUndefined();
    flaky = false;
  });

  it('restores the scroll on a move in the history and a reload, whatever the fragment', async () => {
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    const scrollIntoView = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    deepTarget('bio');
    await start('/#bio');
    await navigation.navigate(`${ORIGIN}/users/1`).finished;
    await navigation.traverse(0).finished;
    await navigation.reload().finished;
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1`]);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('goes back to where the reader left each entry, whatever the browser restored, never read while its page is not shown', async () => {
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    const leave = (top: number): void => {
      vi.stubGlobal('scrollY', top);
    };
    const wentTo = (): unknown[] => scrollTo.mock.calls.splice(0).map(([options]) => options);
    const router = await start();
    onTestFinished(() => void vi.unstubAllGlobals());
    leave(60);
    await router.navigate('/users/1');
    leave(3000);
    await router.navigate('/users/2');
    expect(wentTo()).toEqual([]);

    leave(500);
    await navigation.traverse(1).finished;
    expect(wentTo()).toEqual([{ left: 0, top: 3000, behavior: 'instant' }]);

    leave(700);
    await navigation.reload().finished;
    expect(wentTo()).toEqual([{ left: 0, top: 700, behavior: 'instant' }]);

    // the address bar shows the first entry, the page still the one of the second
    navigation.traverse(0).finished!.catch(() => undefined);
    leave(900);
    await navigation.traverse(2).finished;
    leave(500);
    await navigation.traverse(0).finished;
    expect(wentTo()).toEqual([{ left: 0, top: 500, behavior: 'instant' }, { left: 0, top: 60, behavior: 'instant' }]);
  });

  it('leaves to the browser the scroll of an entry shown again from its cache, which WebKit tells as a move to the entry shown', async () => {
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    const router = await start();
    await router.navigate('/users/1');
    await navigation.traverse(0).finished;
    expect(scrollTo).toHaveBeenCalledTimes(1);

    navigation.scrolls.length = 0;
    await navigation.traverse(0).finished;
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(navigation.scrolls).toEqual([`${ORIGIN}/`]);
  });

  it('leaves the scroll of an entry of another document to the browser', async () => {
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    await start();
    navigation.history.push({ url: `${ORIGIN}/users/1`, key: 'other', state: undefined });
    await navigation.traverse(1).finished;
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1`]);
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('shows and scrolls a move in the history in the next task, once the browser made it, unless superseded meanwhile', async () => {
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    const router = await start();
    await router.navigate('/users/1');
    await router.navigate('/users/2');
    navigation.scrolls.length = 0;
    const move = async (index: number): Promise<void> => {
      navigation.traverse(index).finished!.catch(() => undefined);
      for (let i = 0; i < 30; i++) {
        await Promise.resolve();
      }
    };
    await move(1);
    expect(router.path()).toBe('/users/2');
    expect(scrollTo).not.toHaveBeenCalled();
    await flush();
    expect(router.path()).toBe('/users/1');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    await move(0);
    await router.navigate('/users/3');
    await flush();
    expect(router.path()).toBe('/users/3');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/3`]);
  });

  it('scrolls the navigation issued again once guarded, never one showing nothing new', async () => {
    const router = await start();
    expect(await router.navigate('/old')).toBe('redirected');
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1`]);
    expect(await router.navigate('/private')).toBe('blocked');
    // a move in the history refused is taken back, superseded
    navigation.history.push({ url: `${ORIGIN}/private`, state: undefined, key: 'private' });
    navigation.traverse(2).finished!.catch(() => undefined);
    await flush();
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/1`]);
    expect(router.path()).toBe('/users/1');
  });

  it('never scrolls a navigation another one supersedes', async () => {
    let release!: () => void;
    const routes: Route[] = [
      { path: '', component: HomePage },
      { path: 'lazy', load: () => new Promise(resolve => release = () => resolve(UserPage)) },
      { path: 'users/:id', component: UserPage }
    ];
    const router = await start('/', undefined, routes);
    const lazy = router.navigate('/lazy');
    await router.navigate('/users/2');
    release();
    expect(await lazy).toBe('cancelled');
    expect(navigation.scrolls).toEqual([`${ORIGIN}/users/2`]);
  });

  it('announces the page when the path changes, by the title the page set, else the path', async () => {
    const router = await start();
    expect(announcer()).toBeNull();
    await router.navigate('/users/1');
    const region = announcer()!;
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.style.position).toBe('absolute');
    expect(region.textContent).toBe('/users/1');
    await router.navigate('/titled');
    expect(region.textContent).toBe('Titled by the page');
    // the title of the page left is never announced
    await router.navigate('/users/2');
    expect(region.textContent).toBe('/users/2');
    document.title = 'Changed';
    await router.navigate('?tab=posts');
    await router.navigate('#bio');
    await router.navigate('/users/2#bio', { force: true });
    expect(region.textContent).toBe('/users/2');
    expect(document.body.querySelectorAll('[aria-live]').length).toBe(1);
    router[Symbol.dispose]();
    expect(announcer()).toBeNull();
  });

  it('announces the page of a first URL a guard refused, once it lets the visitor in', async () => {
    let signed = false;
    navigation = new FakeNavigation(`${ORIGIN}/admin`);
    (globalThis as { navigation?: unknown }).navigation = navigation;
    await provideRoot(provideRouter([{ path: 'admin', component: UserPage, canActivate: [() => signed] }], withGuards(), withAnnouncer()));
    const router = inject(document, Router);
    expect(await router.navigate('/admin')).toBe('blocked');
    signed = true;
    expect(await router.navigate('/admin')).toBe('done');
    expect(announcer()!.textContent).toBe('/admin');
  });

  it('announces an error page shown or left at the same path', async () => {
    const router = await start();
    await router.navigate('/flaky');
    flaky = true;
    try {
      expect(await router.navigate('/flaky', { force: true })).toBe('error');
      expect(announcer()!.textContent).toBe('/flaky');
      announcer()!.textContent = '';
      expect(await router.navigate('/flaky', { force: true })).toBe('error');
      expect(announcer()!.textContent).toBe('');
      flaky = false;
      await router.navigate('/flaky', { force: true });
      expect(announcer()!.textContent).toBe('/flaky');
    } finally {
      flaky = false;
    }
  });

  it('relies on a fake refusing a scroll once the handlers settled, as the browser does', async () => {
    const fake = new FakeNavigation(`${ORIGIN}/`);
    let event!: NavigateEvent;
    fake.addEventListener('navigate', given => {
      event = given as NavigateEvent;
      event.intercept({ handler: () => Promise.resolve() });
    });
    await fake.navigate(`${ORIGIN}/a`).finished;
    expect(() => event.scroll()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
  });

  it('announces nothing for the first URL, redirected or not, nor without withAnnouncer()', async () => {
    await start('/old');
    expect(announcer()).toBeNull();
    disposeProviders(document);
    resetRoot();
    const router = await start('/', []);
    await router.navigate('/users/1');
    expect(announcer()).toBeNull();
  });
});
