// @vitest-environment happy-dom
import { disposeProviders, provideRoot, resetRoot } from '@xaendar/di';
import { provideRouter } from '@xaendar/router';
import { installFakeNavigation } from '@xaendar/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

// The namespace keeps the type of the symbol, which destructuring widens
const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { PrefetchDirective } = await import('./prefetch.directive');
const { HOVER_DELAY } = await import('../../models/prefetch-link/prefetch-link.model');

/**
 * A page of the routes.
 */
class Page extends HTMLElement {}
customElements.define('prefetch-directive-page', Page);

/**
 * The handlers and the hooks of the directive, called as the runtime calls them.
 */
type Handlers = { _onPointerEnter(): void, _onPointerLeave(): void, _onFocusIn(): void, _onTouchStart(): void, _onClick(): void, onConnect(): void, onDisconnect(): void, onDestroy(): void };

let navigation: Disposable;
const load = vi.fn(() => Promise.resolve(Page));

/**
 * Applies the directive to a connected `<a>` of the `href` given, binding its inputs.
 */
function apply(href: string, inputs: Record<string, unknown> = {}, init = true): Handlers {
  const element = document.createElement('a');
  element.setAttribute('href', href);
  document.body.append(element);
  const directive = new PrefetchDirective();
  directive[core._SET_DIRECTIVE_ELEMENT] = element;
  for (const [name, value] of Object.entries(inputs)) {
    _setInput(undefined as never, directive, { name, value } as never);
  }

  if (init) {
    directive.onInit();
  }

  return directive as unknown as Handlers;
}

beforeEach(async () => {
  vi.useFakeTimers();
  navigation = installFakeNavigation(new URL('/', location.origin).href);
  await provideRoot(provideRouter([{ path: '', component: Page }, { path: 'lazy', load }]));
});

afterEach(() => {
  document.body.replaceChildren();
  disposeProviders(document);
  resetRoot();
  navigation[Symbol.dispose]();
  load.mockClear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('PrefetchDirective', () => {
  it('is the custom directive of the selector prefetch', () => {
    expect(_resolveDirective({ selector: 'prefetch' }, CustomDirective, undefined)).toBe(PrefetchDirective);
  });

  it('loads what its link shows when the pointer stays on it, at once on focus and touch', () => {
    const hovered = apply('/lazy');
    hovered._onPointerEnter();
    hovered._onPointerLeave();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(load).not.toHaveBeenCalled();

    hovered._onPointerEnter();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(load).toHaveBeenCalledTimes(1);

    hovered._onFocusIn();
    hovered._onTouchStart();
    // the class is loading: asked once
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads nothing for a link followed before the delay', () => {
    const followed = apply('/lazy');
    followed._onPointerEnter();
    followed._onClick();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(load).not.toHaveBeenCalled();
  });

  it('watches its link with the visible trigger while it is connected', () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      public observe = observe;
      public unobserve = vi.fn();
      public disconnect = disconnect;
    });
    const seen = apply('/lazy', { on: 'visible' });
    expect(observe).toHaveBeenCalledTimes(1);
    seen.onDisconnect();
    expect(disconnect).toHaveBeenCalledTimes(1);
    seen.onConnect();
    expect(observe).toHaveBeenCalledTimes(2);
    seen.onDestroy();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });

  it('does nothing before it starts', () => {
    const idle = apply('/lazy', {}, false);
    idle._onPointerEnter();
    idle._onPointerLeave();
    idle._onFocusIn();
    idle._onTouchStart();
    idle._onClick();
    idle.onConnect();
    idle.onDisconnect();
    idle.onDestroy();
    vi.advanceTimersByTime(HOVER_DELAY);
    expect(load).not.toHaveBeenCalled();
  });
});
