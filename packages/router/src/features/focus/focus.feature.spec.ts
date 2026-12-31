// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { startRouter } from '../../testing';
import type { Route } from '../../types/route.type';
import { withErrorComponent } from '../error-component/error-component.feature';
import { withPreloads } from '../preloads/preloads.feature';
import { withGuards } from '../guards/guards.feature';
import { withFocus } from './focus.feature';

/**
 * A page rendering a heading, a main region and a link in its shadow root.
 */
class Page extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = '<section><h1>Title</h1><main tabindex="0">Content</main><a href="/">Home</a></section>';
  }
}

/**
 * A page without heading.
 */
class Bare extends HTMLElement {}

let fail = true;
const ROUTES: readonly Route[] = [
  { path: '', component: Bare },
  { path: 'users/:id', component: Page },
  { path: 'bare', component: Bare },
  { path: 'blocked', component: Page, canActivate: [() => false] },
  { path: 'flaky', component: Page, preload: { value: () => {
    if (fail) {
      throw new Error('down');
    }

    return 1;
  } } }
];

/**
 * The element holding the focus, in the shadow root of the page shown or in the document.
 */
function focused(page: Element | undefined): Element | null {
  return page?.shadowRoot?.activeElement ?? document.activeElement;
}

beforeAll(() => {
  loadSignals();
  customElements.define('focus-page', Page);
  customElements.define('focus-bare-page', Bare);
});

describe('withFocus()', () => {
  it('gives the focus to the heading of the page a navigation shows, found in its shadow root', async () => {
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus()] });
    // the first URL is the document's: nothing moved
    expect(document.activeElement).toBe(document.body);

    expect(await app.navigate('/users/1')).toBe('done');
    expect(app.navigation.intercepted).toMatchObject({ scroll: 'manual', focusReset: 'manual' });
    const heading = app.page()!.shadowRoot!.querySelector('h1')!;
    expect(focused(app.page())).toBe(heading);
    expect(heading.getAttribute('tabindex')).toBe('-1');
  });

  it('makes an effect starting the navigation, as by a click on a link, depend on nothing the router reads', async () => {
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus()] });
    const following = new Signal.Computed(() => void app.navigation.dispatch(`${location.origin}/users/1`, { navigationType: 'push' }));
    following.get();
    expect(Signal.subtle.introspectSources(following)).toEqual([]);
    expect(await app.navigate('/bare')).toBe('done');
    following.get();
    expect(app.router.url()).toBe('/bare');
  });

  it('gives the focus to the page of a first URL a guard refused, once it lets the visitor in', async () => {
    let signed = false;
    using app = await startRouter([{ path: 'admin', component: Page, canActivate: [() => signed] }], { url: '/admin', features: [withGuards(), withFocus()] });
    signed = true;
    expect(await app.navigate('/admin')).toBe('done');
    expect(focused(app.page())).toBe(app.page()!.shadowRoot!.querySelector('h1'));
  });

  it('leaves the focus where it is for the query of a path the guards let no route match, with and without the feature', async () => {
    for (const features of [[withGuards()], [withGuards(), withFocus()]]) {
      let known = false;
      using app = await startRouter([{ path: 'lang/:lang', component: Page, canMatch: [() => known] }], { url: '/lang/xx', features });
      const field = document.body.appendChild(document.createElement('input'));
      field.focus();
      await app.navigate('?q=a');
      await app.navigate('?q=ab');
      expect(app.router.url()).toBe('/lang/xx?q=ab');
      expect(app.router.matches()).toEqual([]);
      expect(document.activeElement).toBe(field);

      // a page shown at last is a page as any
      known = true;
      await app.navigate('?q=abc');
      expect(app.router.matches()).toHaveLength(1);
      expect(focused(app.page())).toBe(features.length > 1 ? app.page()!.shadowRoot!.querySelector('h1') : document.body);
      field.remove();
    }
  });

  it('leaves the focus where it is for the query, to the router for a fragment, to the browser for the history and a reload', async () => {
    using app = await startRouter(ROUTES, { url: '/users/1', features: [withPreloads(), withFocus()] });
    const { navigation } = app;

    await app.navigate('/users/1?tab=posts');
    expect(navigation.intercepted!.focusReset).toBe('manual');
    await app.navigate('/users/2#bio');
    expect(navigation.intercepted!.focusReset).toBe('manual');
    expect(focused(app.page())).toBe(document.body);
    await app.back();
    expect(navigation.intercepted!.focusReset).toBeUndefined();
    await navigation.reload().finished;
    expect(navigation.intercepted!.focusReset).toBeUndefined();
    expect(focused(app.page())).toBe(document.body);
  });

  it('takes a selector or a function, keeps the tabindex of an element that has one and gives a page without the element its autofocus or the document', async () => {
    {
      using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus('main')] });
      await app.navigate('/users/1');
      const main = app.page()!.shadowRoot!.querySelector('main')!;
      expect(focused(app.page())).toBe(main);
      expect(main.getAttribute('tabindex')).toBe('0');

      // no such element: the focus never stays on the page left
      await app.navigate('/bare');
      expect(app.navigation.intercepted!.focusReset).toBe('manual');
      expect(document.activeElement).toBe(document.body);

      // the link followed, in the shadow root of an element that stays, loses it
      const shell = document.createElement('div');
      const link = shell.attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
      document.body.append(shell);
      link.focus();
      expect(shell.shadowRoot!.activeElement).toBe(link);
      await app.navigate('/users/2');
      link.focus();
      await app.navigate('/bare');
      expect(shell.shadowRoot!.activeElement).toBeNull();
      shell.remove();

      // the first element with `autofocus`, as the browser's own reset
      const field = document.createElement('input');
      field.setAttribute('autofocus', '');
      document.body.append(field);
      await app.navigate('/');
      expect(document.activeElement).toBe(field);
      field.remove();
    }

    let target: Element | null | undefined;
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus(() => target)] });
    await app.navigate('/bare');
    expect(document.activeElement).toBe(document.body);

    const button = document.createElement('button');
    document.body.append(button);
    target = button;
    await app.navigate('/users/1');
    expect(document.activeElement).toBe(button);
    expect(button.hasAttribute('tabindex')).toBe(false);
    // an SVG element is no element to focus
    target = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    await app.navigate('/bare');
    expect(document.activeElement).toBe(document.body);
    button.remove();
  });

  it('takes the focus away from an element holding it itself in the shadow root of another one', async () => {
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus('main')] });
    // a focusable host (a button component) in the shadow root of a shell, which stays
    const shell = document.body.appendChild(document.createElement('div'));
    const button = shell.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'));
    button.tabIndex = 0;
    button.attachShadow({ mode: 'open' }).innerHTML = '<span>Bare</span>';
    button.focus();
    expect(shell.shadowRoot!.activeElement).toBe(button);

    await app.navigate('/bare');
    expect(shell.shadowRoot!.activeElement).toBeNull();
    expect(document.activeElement).toBe(document.body);
    shell.remove();
  });

  it('reports a selector or a function throwing, the page shown', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const error = new Error('no shell');
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus(() => {
      throw error;
    })] });

    expect(await app.navigate('/users/1')).toBe('done');
    expect(app.router.path()).toBe('/users/1');
    expect(reported).toHaveBeenCalledWith(error);
    vi.unstubAllGlobals();
  });

  it('moves nothing for a navigation showing nothing new, and focuses the page after an error page', async () => {
    using app = await startRouter(ROUTES, { features: [withPreloads(), withFocus(), withErrorComponent(Bare)] });
    expect(await app.navigate('/blocked')).toBe('blocked');
    expect(document.activeElement).toBe(document.body);

    const first = app.router.navigate('/users/1');
    const second = app.navigate('/bare');
    expect(await first).toBe('cancelled');
    expect(await second).toBe('done');
    expect(document.activeElement).toBe(document.body);

    fail = true;
    expect(await app.navigate('/flaky')).toBe('error');
    fail = false;
    // the same path, shown at last
    expect(await app.navigate('/flaky', { force: true })).toBe('done');
    expect(app.navigation.intercepted!.focusReset).toBe('manual');
    expect(focused(app.page())).toBe(app.page()!.shadowRoot!.querySelector('h1'));
  });
});
