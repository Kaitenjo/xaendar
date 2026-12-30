// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { signal } from '@xaendar/reactivity';
import { provideRouter, Router, withPreloads } from '@xaendar/router';
import { installFakeNavigation } from '@xaendar/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOVER_DELAY, PrefetchLink, type PrefetchLinkInputs } from './prefetch-link.model';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * A page of the routes.
 */
class Page extends HTMLElement {}
customElements.define('prefetch-link-page', Page);

/**
 * The observers created, with what tells them their element is in view or not.
 */
const observers: FakeObserver[] = [];

/**
 * An `IntersectionObserver` a spec notifies itself.
 */
class FakeObserver {
  public readonly observed: Element[] = [];
  public disconnected = false;

  constructor(private readonly _callback: (entries: { isIntersecting: boolean }[]) => void) {
    observers.push(this);
  }

  public observe(element: Element): void {
    if (!this.observed.includes(element)) {
      this.observed.push(element);
    }
  }

  public unobserve(element: Element): void {
    this.observed.splice(0, this.observed.length, ...this.observed.filter(observed => observed !== element));
  }

  public disconnect(): void {
    this.disconnected = true;
  }

  public tell(isIntersecting: boolean): void {
    this._callback([{ isIntersecting }]);
  }
}

let navigation: Disposable;
let router: Router;
const about = vi.fn(() => Promise.resolve(Page));
const user = vi.fn(() => 'user');

/**
 * Creates the link of an element, its inputs the defaults but the ones given.
 */
function link(element: HTMLElement, inputs: Partial<{ [K in keyof PrefetchLinkInputs]: ReturnType<PrefetchLinkInputs[K]> }> = {}): PrefetchLink {
  const values = { on: 'hover', to: null, preloads: false, ...inputs };
  const getters = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, () => value]));
  return new PrefetchLink(getters as unknown as PrefetchLinkInputs, router, element);
}

/**
 * Creates an `<a>` with the `href` given, or none.
 */
function anchor(href?: string): HTMLAnchorElement {
  const created = document.createElement('a');
  if (href !== undefined) {
    created.setAttribute('href', href);
  }

  document.body.append(created);
  return created;
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  navigation = installFakeNavigation(new URL('/', location.origin).href);
  await provideRoot(provideRouter([
    { path: '', component: Page },
    { path: 'about', load: about },
    { path: 'users/:id', component: Page, preload: { user } }
  ], withPreloads()));
  router = inject(document, Router);
});

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  navigation[Symbol.dispose]();
  observers.length = 0;
  about.mockClear();
  user.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('PrefetchLink', () => {
  it('loads what the href of its element shows once the pointer stayed on it, never for a pointer passing', () => {
    const hovered = link(anchor('/about'));
    hovered.connect();
    expect(observers).toEqual([]);

    hovered.enter();
    vi.advanceTimersByTime(HOVER_DELAY - 1);
    hovered.leave();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(about).not.toHaveBeenCalled();

    hovered.enter();
    // a second event while it waits starts nothing more
    hovered.enter();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(about).toHaveBeenCalledTimes(1);
  });

  it('loads at once when the link takes the focus or is touched, and nothing once disconnected', () => {
    const reached = link(anchor('/about'));
    reached.enter();
    reached.reach();
    expect(about).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(about).toHaveBeenCalledTimes(1);

    const left = link(anchor('/users/42'), { preloads: true });
    left.enter();
    left.disconnect();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(user).not.toHaveBeenCalled();
  });

  it('takes the target given over the href, with the preloads when asked', () => {
    link(anchor('/about'), { to: '/users/42', preloads: true }).load();
    expect(user).toHaveBeenCalledTimes(1);
    expect(about).not.toHaveBeenCalled();

    link(anchor('/users/7')).load();
    expect(user).toHaveBeenCalledTimes(1);
  });

  it('loads nothing for an element without target, an href that is no URL, nor a reader saving data', () => {
    const prefetched = vi.spyOn(router, 'href');
    link(anchor()).load();
    link(anchor('http://[')).load();
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    link(anchor('/about')).load();
    expect(about).not.toHaveBeenCalled();
    expect(prefetched).not.toHaveBeenCalled();
  });

  it('loads when the link comes into view with the visible trigger, once, and ignores the pointer', () => {
    const element = anchor('/about');
    const seen = link(element, { on: 'visible' });
    seen.connect();
    // connected again, it is watched once
    seen.connect();
    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toEqual([element]);

    seen.enter();
    seen.reach();
    vi.advanceTimersByTime(HOVER_DELAY);
    observers[0].tell(false);
    expect(about).not.toHaveBeenCalled();

    observers[0].tell(true);
    expect(about).toHaveBeenCalledTimes(1);
    expect(observers[0].observed).toEqual([]);

    // a connection after it was seen watches it again: the page it was in came back
    seen.disconnect();
    expect(observers[0].disconnected).toBe(true);
    seen.connect();
    expect(observers).toHaveLength(2);
    seen.disconnect();
    expect(observers[1].disconnected).toBe(true);
  });

  it('loads a link in view once its href comes, and again once it links to another path', async () => {
    const element = anchor();
    const seen = link(element, { on: 'visible', preloads: true });
    seen.connect();
    const [view] = observers;
    expect(view.observed).toEqual([]);

    // the observers of the attributes are told in a microtask
    const show = async (href: string | null): Promise<void> => {
      if (href === null) {
        element.removeAttribute('href');
      } else {
        element.setAttribute('href', href);
      }
      await vi.advanceTimersByTimeAsync(0);
    };
    await show('/users/1');
    expect(view.observed).toEqual([element]);
    view.tell(true);
    expect(user).toHaveBeenCalledTimes(1);

    await show('/users/1?page=2#top');
    expect(view.observed).toEqual([]);
    await show('/users/2');
    expect(view.observed).toEqual([element]);
    // back before it was seen, then no link at all
    await show('/users/1');
    expect(view.observed).toEqual([]);
    await show('/users/2');
    await show(null);
    expect(view.observed).toEqual([]);
    await show('/users/2');
    view.tell(true);
    expect(user).toHaveBeenCalledTimes(2);

    seen.disconnect();
    await show('/users/3');
    expect(view.observed).toEqual([]);
  });

  it('follows the target given, a relative one with the page shown, until it is disconnected', async () => {
    const to = signal<string | null>(null);
    const element = document.createElement('div');
    const seen = new PrefetchLink({ on: () => 'visible', to, preloads: () => false }, router, element);
    seen.connect();
    const [view] = observers;
    expect(view.observed).toEqual([]);

    const give = async (target: string | null): Promise<void> => {
      to.set(target);
      await vi.advanceTimersByTimeAsync(0);
    };
    await give('/about');
    expect(view.observed).toEqual([element]);
    view.tell(true);
    expect(about).toHaveBeenCalledTimes(1);
    await give('/about?tab=team');
    expect(view.observed).toEqual([]);

    await give('./2');
    view.tell(true);
    expect(view.observed).toEqual([]);
    await router.navigate('/users/1');
    await vi.advanceTimersByTimeAsync(0);
    expect(view.observed).toEqual([element]);

    // out of the application
    await give('https://elsewhere.example/');
    expect(view.observed).toEqual([]);
    seen.disconnect();
    await give('/users/7');
    expect(view.observed).toEqual([]);
  });

  it('watches nothing where no IntersectionObserver exists', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const seen = link(anchor('/about'), { on: 'visible' });
    seen.connect();
    seen.disconnect();
    expect(observers).toEqual([]);
  });
});
