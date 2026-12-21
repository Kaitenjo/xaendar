// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withAnnouncer } from '../../features/announcer/announcer.feature';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withFocus } from '../../features/focus/focus.feature';
import { withGuards } from '../../features/guards/guards.feature';
import { withHead } from '../../features/head/head.feature';
import { withPreloadCache } from '../../features/preload-cache/preload-cache.feature';
import { withTitle } from '../../features/title/title.feature';
import { withViewTransitions } from '../../features/view-transitions/view-transitions.feature';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import { provideRouter } from './provide-router.utils';

// The flags of the build read through getters, so that a spec checks what the bundle of a browser leaves out
const flags = vi.hoisted(() => ({ server: true, hydration: true }));
vi.mock('../build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  get HYDRATION() {
    return flags.hydration;
  }
}));

class HomePage extends HTMLElement {}
class ErrorPage extends HTMLElement {}

const ORIGIN = location.origin;

/**
 * Installs a fake Navigation API showing an URL.
 */
function install(path = '/'): FakeNavigation {
  const navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  return navigation;
}

beforeAll(() => loadSignals());

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  document.body.replaceChildren();
});

describe('provideRouter', () => {
  it('gives the router itself without features, and one class per set of features, whatever their order', () => {
    const routes = [{ path: '', component: HomePage }];
    const classOf = (providers: ReturnType<typeof provideRouter>): unknown => providers[2].class;
    // extended with the rendering of a request wherever the code may run on the server
    const plain = classOf(provideRouter(routes));
    expect((plain as { prototype: unknown }).prototype).toBeInstanceOf(Router);
    expect(classOf(provideRouter(routes))).toBe(plain);
    const guarded = classOf(provideRouter(routes, withGuards(), withAnnouncer()));
    expect(guarded).not.toBe(Router);
    expect((guarded as { prototype: unknown }).prototype).toBeInstanceOf(Router);
    expect(classOf(provideRouter(routes, withAnnouncer(), withGuards(), withGuards()))).toBe(guarded);
    expect(classOf(provideRouter(routes, withGuards()))).not.toBe(guarded);
    // a feature giving a value only extends nothing
    expect(classOf(provideRouter(routes, withTitle(title => title), withErrorComponent(ErrorPage)))).toBe(plain);
  });

  it('applies the features in the numeric order of their order, 9 before 10', () => {
    const extended = provideRouter([], withPreloadCache(), withFocus(), withGuards())[2].class as { name: string };
    const chain: string[] = [];
    for (let base = extended; base !== Router; base = Object.getPrototypeOf(base)) {
      chain.push(base.name);
    }

    expect(chain).toEqual(['CachingRouter', 'FocusingRouter', 'GuardedRouter', 'ServedRouter']);
  });

  it('gives the router itself without features in the bundle of a browser, which leaves the rendering of a request out', async () => {
    flags.server = false;
    vi.resetModules();
    try {
      const fresh = await import('./provide-router.utils');
      const { Router: FreshRouter } = await import('../../models/router/router.model');
      expect(fresh.provideRouter([])[2].class).toBe(FreshRouter);
    } finally {
      flags.server = true;
      vi.resetModules();
    }
  });

  it('merges the values of the features, the last one given winning', () => {
    const first = (): undefined => undefined;
    const last = (): undefined => undefined;
    const [, options] = provideRouter([], withHead(first), withViewTransitions({ onDemand: true }), withHead(last), withErrorComponent(ErrorPage));
    expect(options.value).toEqual({ head: last, viewTransitions: false, errorComponent: ErrorPage });
    expect(provideRouter([], withViewTransitions())[1].value).toEqual({ viewTransitions: true });
  });

  it('starts a router of the class extended, the value of Router', async () => {
    install();
    await provideRoot(provideRouter([{ path: '', component: HomePage, canActivate: [() => true] }], withGuards()));
    const router = inject(document, Router);
    expect(router).toBeInstanceOf(Router);
    expect(router.path()).toBe('/');
  });

  it.each([
    ['a guard', { path: '', component: HomePage, canActivate: [() => true] }],
    ['a redirect', { path: '', redirectTo: '/home' }],
    ['a preload', { path: '', component: HomePage, preload: { value: () => 1 } }],
    ['a guard of a nested route', { path: '', children: [{ path: '', component: HomePage, canMatch: [() => true] }] }]
  ])('refuses a table declaring %s without withGuards(), in the browser', async (_name, route) => {
    install();
    await expect(provideRoot(provideRouter([route]))).rejects.toThrow(new TypeError('@xaendar/router: the routes declare guards, redirects or preloads, which need withGuards(): provideRouter(routes, withGuards())'));
  });
});
