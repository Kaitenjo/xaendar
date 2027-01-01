// @vitest-environment happy-dom
import { _REPLAYED_KEY } from '@xaendar/core';
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { provideRouter, Router } from '@xaendar/router';
import { installFakeNavigation } from '@xaendar/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterLink, type RouterLinkInputs } from './router-link.model';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * A page of the routes.
 */
class Page extends HTMLElement {}
customElements.define('link-page', Page);

let navigation: Disposable;
let router: Router;

/**
 * Creates the link of an element, its inputs the defaults but the ones given.
 */
function link(element: Element, inputs: Partial<{ [K in keyof RouterLinkInputs]: ReturnType<RouterLinkInputs[K]> }>): RouterLink {
  const values = { to: null, query: undefined, queryHandling: undefined, data: undefined, replace: false, force: false, viewTransition: undefined, scroll: 'auto', activeClass: null, exact: false, matchQuery: false, ariaCurrent: 'page', ...inputs };
  const getters = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, () => value]));
  return new RouterLink(getters as unknown as RouterLinkInputs, router, element);
}

/**
 * Creates an element of a tag with the attributes given.
 */
function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    created.setAttribute(name, value);
  }
  return created;
}

/**
 * A click, cancelable.
 */
function click(init: MouseEventInit = {}): MouseEvent {
  return new MouseEvent('click', { cancelable: true, ...init });
}

beforeEach(async () => {
  navigation = installFakeNavigation(new URL('/users/42?tab=posts', location.origin).href);
  await provideRoot(provideRouter([{ path: '', component: Page }, { path: 'users', component: Page, children: [{ path: ':id', component: Page }] }, { path: 'about', component: Page }]));
  router = inject(document, Router);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  navigation[Symbol.dispose]();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RouterLink', () => {
  it('writes the href of a link, with the query, and none on another element or without target', () => {
    expect(link(element('a'), { to: '/about', query: { q: 'tea' } }).href()).toBe('/about?q=tea');
    expect(link(element('area'), { to: '?page=2', queryHandling: 'merge' }).href()).toBe('/users/42?tab=posts&page=2');
    expect(link(element('a'), {}).href()).toBeNull();
    expect(link(element('button'), { to: '/about' }).href()).toBeNull();
  });

  it('gives an element that is no link the role of a link and a tabindex, only with a target', () => {
    const button = link(element('span'), { to: '/about' });
    expect([button.role(), button.tabIndex()]).toEqual(['link', 0]);
    const inert = link(element('span'), {});
    expect([inert.role(), inert.tabIndex()]).toEqual([null, null]);
    const anchor = link(element('a'), { to: '/about' });
    expect([anchor.role(), anchor.tabIndex()]).toEqual([null, null]);
  });

  it('gives the active classes while the target or a path below it is shown, only the target with exact', () => {
    expect(link(element('a'), { to: '/users', activeClass: 'active' }).activeClasses()).toBe('active');
    expect(link(element('a'), { to: '/users', activeClass: 'active', exact: true }).activeClasses()).toBeNull();
    expect(link(element('a'), { to: '/users/42', activeClass: 'active current', exact: true }).activeClasses()).toBe('active current');
    expect(link(element('a'), { to: '/about', activeClass: 'active' }).activeClasses()).toBeNull();
    expect(link(element('a'), { to: '/users' }).activeClasses()).toBeNull();
  });

  it('gives aria-current to the link of the current page only', () => {
    expect(link(element('a'), { to: '/users/42' }).ariaCurrent()).toBe('page');
    expect(link(element('a'), { to: '/users/42', ariaCurrent: 'location' }).ariaCurrent()).toBe('location');
    expect(link(element('a'), { to: '/users' }).ariaCurrent()).toBeNull();
    expect(link(element('a'), { to: '/users/42', ariaCurrent: null }).ariaCurrent()).toBeNull();
  });

  it('reads the inputs telling more of an active link only for a link whose path is the one shown', () => {
    const read = (to: string): string[] => {
      const names = new Array<string>();
      const values: Record<string, unknown> = { to, activeClass: 'active', exact: false, matchQuery: false, ariaCurrent: 'page' };
      const inputs = new Proxy({}, { get: (_, name: string) => () => {
        names.push(name);
        return values[name];
      } }) as RouterLinkInputs;
      const created = new RouterLink(inputs, router, element('a'));
      created.activeClasses();
      created.ariaCurrent();
      return [...new Set(names)];
    };
    expect(read('/about')).toEqual(['activeClass', 'to']);
    expect(read('/users')).toEqual(['activeClass', 'to', 'exact', 'matchQuery']);
    expect(read('/users/42')).toEqual(['activeClass', 'to', 'exact', 'matchQuery', 'ariaCurrent']);
  });

  it('compares the query and the fragment of the link too with matchQuery, the URL shown holding more', async () => {
    const active = (inputs: Parameters<typeof link>[1]): string | null => link(element('a'), { activeClass: 'active', matchQuery: true, ...inputs }).activeClasses();
    await router.navigate('/users/42?tab=posts&tag=a&tag=b&utm=x#top');

    expect(active({ to: '?tab=posts' })).toBe('active');
    expect(active({ to: '?tab=likes' })).toBeNull();
    expect(active({ to: '/users/42', query: { tab: 'posts' } })).toBe('active');
    expect(active({ to: '/users', query: { tab: 'posts' } })).toBe('active');
    expect(active({ to: '/users', query: { tab: 'posts' }, exact: true })).toBeNull();
    expect(active({ to: '/about', query: { tab: 'posts' } })).toBeNull();
    expect(active({ to: '/users/42' })).toBe('active');
    expect(active({ to: '?', query: { tag: ['a', 'b'] } })).toBe('active');
    expect(active({ to: '?', query: { tag: ['b', 'a'] } })).toBeNull();
    expect(active({ to: '?', query: { tag: 'a' } })).toBeNull();
    expect(active({ to: '?', query: { missing: '1' } })).toBeNull();
    expect(active({ to: '?page=2', queryHandling: 'merge' })).toBeNull();
    expect(active({ to: '#top' })).toBe('active');
    expect(active({ to: '#bottom' })).toBeNull();
    expect(active({ to: '?tab=posts#top' })).toBe('active');
    expect(active({ to: 'https://elsewhere.example/', query: { tab: 'posts' } })).toBeNull();
    expect(active({})).toBeNull();
    expect(link(element('a'), { to: '?tab=posts', matchQuery: true }).ariaCurrent()).toBe('page');
    expect(link(element('a'), { to: '/users', query: { tab: 'posts' }, matchQuery: true }).ariaCurrent()).toBeNull();
  });

  it('makes a link active with matchQuery only without the parameters its query removes', async () => {
    const merged = { to: '?', queryHandling: 'merge', matchQuery: true } as const;
    const links = {
      all: { ...merged, query: { tab: null } },
      allOfPath: { to: '/users/42', query: { tab: null }, matchQuery: true },
      posts: { ...merged, query: { tab: 'posts' } },
      plain: { to: '/users/42', matchQuery: true },
      firstPage: { ...merged, query: { page: null } },
      undefinedTab: { ...merged, query: { tab: undefined } },
      emptyTab: { ...merged, query: { tab: [] } },
      // the query is ignored: the tab shown stays in the link
      preserved: { to: '?', query: { tab: null }, queryHandling: 'preserve', matchQuery: true }
    } as const;
    const active = (): string[] => Object.entries(links).filter(([, inputs]) => {
      const classes = [false, true].map(exact => link(element('a'), { ...inputs, exact, activeClass: 'active' }).activeClasses());
      const current = link(element('a'), inputs).ariaCurrent();
      // the classes, with `exact` or not, and `aria-current` agree on the page shown
      expect(classes).toEqual(current ? ['active', 'active'] : [null, null]);
      return current;
    }).map(([name]) => name);
    const noTab = ['all', 'allOfPath', 'plain', 'undefinedTab', 'emptyTab', 'preserved'];

    expect(active()).toEqual(['posts', 'plain', 'firstPage', 'preserved']);
    await router.navigate('/users/42');
    expect(active()).toEqual([...noTab.slice(0, 3), 'firstPage', ...noTab.slice(3)]);
    await router.navigate('/users/42?utm_source=newsletter');
    expect(active()).toEqual([...noTab.slice(0, 3), 'firstPage', ...noTab.slice(3)]);
    await router.navigate('/users/42?page=2&sort=asc');
    expect(active()).toEqual(noTab);
    // a parameter without value is there
    await router.navigate('/users/42?tab');
    expect(active()).toEqual(['plain', 'firstPage', 'preserved']);
  });

  it('never makes active with matchQuery a target the router refuses, though it reads as the path shown', async () => {
    await router.navigate('/mailto:me');
    expect(link(element('a'), { to: '/mailto:me', matchQuery: true }).ariaCurrent()).toBe('page');
    expect(link(element('a'), { to: 'mailto:me', matchQuery: true }).ariaCurrent()).toBeNull();
  });

  it('takes a time growing with the length of the query with matchQuery, not with its square', async () => {
    await router.navigate(`/users/42?${Array.from({ length: 40_000 }, (_, i) => i.toString(36)).join('&')}`);
    const merged = link(element('a'), { to: '?tab=posts', queryHandling: 'merge', matchQuery: true });
    const started = process.cpuUsage();
    expect(merged.ariaCurrent()).toBeNull();
    expect(link(element('a'), { to: '?', queryHandling: 'merge', matchQuery: true }).ariaCurrent()).toBe('page');
    // About a tenth of a second, against more than ten when the whole query is walked for each name
    expect(process.cpuUsage(started).user / 1000).toBeLessThan(5000);
  });

  it('never makes active a target of the current page, nor no target', () => {
    expect(link(element('a'), { to: '?tab=likes', activeClass: 'active' }).activeClasses()).toBeNull();
    expect(link(element('a'), { to: '#top' }).ariaCurrent()).toBeNull();
    expect(link(element('a'), { activeClass: 'active' }).activeClasses()).toBeNull();
  });

  it('leaves the click of a plain link to the browser, which the router intercepts', () => {
    const navigate = vi.spyOn(router, 'navigate');
    const event = click();
    link(element('a'), { to: '/about' }).click(event);
    expect(event.defaultPrevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('navigates through the router on a plain click of a link holding an option a link cannot carry', async () => {
    const navigate = vi.spyOn(router, 'navigate');
    for (const inputs of [{ data: { from: 'menu' } }, { replace: true }, { force: true }, { viewTransition: false }, { scroll: 'preserve' as const }]) {
      const event = click();
      link(element('a'), { to: '/about', query: { q: 'tea' }, ...inputs }).click(event);
      expect(event.defaultPrevented).toBe(true);
      expect(navigate).toHaveBeenLastCalledWith('/about', {
        query: { q: 'tea' }, queryHandling: undefined, data: undefined, replace: false, force: false, viewTransition: undefined, scroll: 'auto', ...inputs
      });
    }
    await Promise.resolve();
  });

  it('leaves to the browser the click with a modifier, a target or a download of such a link', () => {
    const navigate = vi.spyOn(router, 'navigate');
    link(element('a'), { to: '/about', replace: true }).click(click({ ctrlKey: true }));
    link(element('a', { target: '_blank' }), { to: '/about', replace: true }).click(click());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('navigates on the click of an element that is no link, opening a new window with Ctrl, Meta or Shift', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue('done');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const button = link(element('span'), { to: '/about', query: { q: 'tea' } });
    button.click(click());
    expect(navigate).toHaveBeenCalledWith('/about', expect.objectContaining({ query: { q: 'tea' } }));
    button.click(click({ metaKey: true }));
    button.click(click({ ctrlKey: true }));
    button.click(click({ shiftKey: true }));
    button.click(click({ altKey: true }));
    expect(open).toHaveBeenCalledTimes(3);
    expect(open).toHaveBeenCalledWith('/about?q=tea', '_blank', 'noopener');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('leaves the text of a card to be selected: the click ending the selection follows nothing, but with Shift', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue('done');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const card = element('div');
    vi.stubGlobal('getSelection', () => ({ toString: () => 'text', getComposedRanges: () => [{ startContainer: card }] }));
    const directive = link(card, { to: '/about' });
    card.addEventListener('click', event => directive.click(event));
    card.dispatchEvent(click({ detail: 1 }));
    expect(navigate).not.toHaveBeenCalled();

    card.dispatchEvent(click({ detail: 1, shiftKey: true }));
    expect(open).toHaveBeenCalledTimes(1);
    vi.stubGlobal('getSelection', () => null);
    card.dispatchEvent(click({ detail: 1 }));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('gives a button the type submitting no form, unless the template gives it one', () => {
    const [button, submit, span] = [element('button'), element('button'), element('span')];
    submit.setAttribute('type', 'submit');
    [button, submit, span].forEach(target => link(target, {}));
    expect([button, submit, span].map(target => target.getAttribute('type'))).toEqual(['button', 'submit', null]);
  });

  it('prevents what the click of a button does, submitting its form, with Alt too, but for one without a target', () => {
    vi.spyOn(router, 'navigate').mockResolvedValue('done');
    vi.spyOn(window, 'open').mockReturnValue(null);
    const cancel = link(element('button'), { to: '/about' });
    const events = [click(), click({ ctrlKey: true }), click({ altKey: true })];
    events.forEach(event => cancel.click(event));
    const inert = click();
    link(element('button'), {}).click(inert);
    expect([...events, inert].map(event => event.defaultPrevented)).toEqual([true, true, true, false]);
  });

  it('ignores the other buttons and the clicks prevented of an element that is no link, and any click without target', () => {
    const navigate = vi.spyOn(router, 'navigate');
    const button = link(element('span'), { to: '/about' });
    button.click(click({ button: 2 }));
    const prevented = click();
    prevented.preventDefault();
    button.click(prevented);
    link(element('span'), {}).click(click());
    link(element('a'), { replace: true }).click(click());
    expect(navigate).not.toHaveBeenCalled();
  });

  it('navigates on Enter of an element that is no link, never of a link, opening a new window with Ctrl, Meta or Shift', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue('done');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    link(element('span'), { to: '/about' }).keydown(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledTimes(1);
    link(element('a'), { to: '/about' }).keydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    link(element('span'), {}).keydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    link(element('span'), { to: '/about' }).keydown(new KeyboardEvent('keydown', { key: ' ' }));
    for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
      link(element('span'), { to: '/about' }).keydown(new KeyboardEvent('keydown', { key: 'Enter', [key]: true }));
    }
    expect(open).toHaveBeenCalledTimes(3);
    expect(open).toHaveBeenCalledWith('/about', '_blank', 'noopener');
    const prevented = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    prevented.preventDefault();
    link(element('span'), { to: '/about' }).keydown(prevented);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('follows the click or the Enter replayed once an element that is no link is hydrated, prevented by the replay', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue('done');
    const replayed = click();
    Object.defineProperty(replayed, _REPLAYED_KEY, { value: true });
    replayed.preventDefault();
    link(element('span'), { to: '/about' }).click(replayed);
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    Object.defineProperty(enter, _REPLAYED_KEY, { value: true });
    enter.preventDefault();
    link(element('span'), { to: '/about' }).keydown(enter);
    expect(navigate).toHaveBeenCalledTimes(2);
    const onLink = click();
    Object.defineProperty(onLink, _REPLAYED_KEY, { value: true });
    onLink.preventDefault();
    link(element('a'), { to: '/about', replace: true }).click(onLink);
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('opens the target of an element that is no link in a new tab on a click of the middle button', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    link(element('span'), { to: '/about' }).auxclick(click({ button: 1 }));
    expect(open).toHaveBeenCalledExactlyOnceWith('/about', '_blank', 'noopener');
    link(element('span'), { to: '/about' }).auxclick(click({ button: 2 }));
    link(element('span'), {}).auxclick(click({ button: 1 }));
    link(element('a'), { to: '/about' }).auxclick(click({ button: 1 }));
    expect(open).toHaveBeenCalledOnce();
  });

  it('leaves to a control inside an element that is no link its clicks and keys', () => {
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue('done');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const card = element('div');
    const text = element('span');
    const button = element('button');
    const icon = element('span');
    button.append(icon);
    card.append(text, button);
    document.body.append(card);
    const cardLink = link(card, { to: '/about' });
    card.addEventListener('click', event => cardLink.click(event));
    card.addEventListener('auxclick', event => cardLink.auxclick(event));
    card.addEventListener('keydown', event => cardLink.keydown(event));
    try {
      icon.dispatchEvent(click({ bubbles: true }));
      icon.dispatchEvent(click({ bubbles: true, button: 1 }));
      const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      button.dispatchEvent(enter);
      expect(enter.defaultPrevented).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      expect(open).not.toHaveBeenCalled();
      text.dispatchEvent(click({ bubbles: true }));
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
      expect(navigate).toHaveBeenCalledTimes(2);
    } finally {
      card.remove();
    }
  });

  it('is no link for a target out of the application, which the router refuses', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
    expect(link(element('a'), { to: 'https://evil.example/x' }).href()).toBeNull();
    const outside = link(element('span'), { to: 'https://evil.example/x' });
    outside.click(click({ ctrlKey: true }));
    outside.click(click());
    expect(open).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('loads the page when the router is not started, as without the Navigation API', () => {
    vi.spyOn(router, 'navigate').mockImplementation(() => {
      throw new TypeError('The router navigates once started');
    });
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({ assign } as unknown as Location);
    link(element('span'), { to: '/about', query: { q: 'tea' } }).click(click());
    expect(assign).toHaveBeenCalledWith('/about?q=tea');
  });

  it('reports the error of a navigation, as the browser reports the one of a link', async () => {
    const error = new Error('guard failed');
    vi.spyOn(router, 'navigate').mockRejectedValue(error);
    const report = vi.fn();
    vi.stubGlobal('reportError', report);
    link(element('span'), { to: '/about' }).click(click());
    await vi.waitFor(() => expect(report).toHaveBeenCalledWith(error));
    vi.unstubAllGlobals();
  });

  it('navigates for real through the router of the document', async () => {
    link(element('span'), { to: '/about', replace: true }).click(click());
    await vi.waitFor(() => expect(router.path()).toBe('/about'));
  });
});
