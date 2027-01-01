// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withAnnouncer } from '../../features/announcer/announcer.feature';
import { withBases } from '../../features/bases/bases.feature';
import { withErrorComponent } from '../../features/error-component/error-component.feature';
import { withFocus } from '../../features/focus/focus.feature';
import { withGuards } from '../../features/guards/guards.feature';
import { withHead } from '../../features/head/head.feature';
import { withPreloadCache } from '../../features/preload-cache/preload-cache.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { withTitle } from '../../features/title/title.feature';
import { withViewTransitions } from '../../features/view-transitions/view-transitions.feature';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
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

/**
 * Lists the names of the classes the features extend the router with, the last one first.
 */
function chainOf(...features: RouterFeature[]): string[] {
  const names: string[] = [];
  for (let one = provideRouter([], ...features)[2].class as { name: string }; one !== Router; one = Object.getPrototypeOf(one)) {
    names.push(one.name);
  }

  return names;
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
    expect(chainOf(withPreloadCache(), withFocus(), withPreloads())).toEqual(['CachingRouter', 'FocusingRouter', 'PreloadingRouter', 'GuardedRouter', 'ServedRouter']);
  });

  it('extends the router with the guards once, whatever the features bringing them', () => {
    const guarding = ['PreloadingRouter', 'GuardedRouter', 'ServedRouter'];
    expect(chainOf(withPreloads())).toEqual(guarding);
    expect(chainOf(withPreloads(), withGuards())).toEqual(guarding);
    expect(chainOf(withBases({ en: '/en/' }))).toEqual(['RebasingRouter', 'GuardedRouter', 'ServedRouter']);
    expect(chainOf(withBases({ en: '/en/' }), withPreloads())).toEqual(['RebasingRouter', ...guarding]);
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
    const [, options] = provideRouter([], withHead(first), withViewTransitions({ onDemand: true }), withHead(last), withErrorComponent(ErrorPage, { title: 'Failed' }));
    expect(options.value).toEqual({ head: last, viewTransitions: false, errorComponent: ErrorPage, errorTitle: 'Failed' });
    expect(provideRouter([], withViewTransitions())[1].value).toEqual({ viewTransitions: true });
  });

  it('starts a router of the class extended, the value of Router', async () => {
    install();
    await provideRoot(provideRouter([{ path: '', component: HomePage, canActivate: [() => true] }], withGuards()));
    const router = inject(document, Router);
    expect(router).toBeInstanceOf(Router);
    expect(router.path()).toBe('/');
  });

  it.each<[string, Route]>([
    ['a guard', { path: '', component: HomePage, canActivate: [() => true] }],
    ['a redirect', { path: '', redirectTo: '/home' }],
    ['a guard of a nested route', { path: '', children: [{ path: '', component: HomePage, canMatch: [() => true] }] }]
  ])('refuses a table declaring %s without withGuards(), in the browser', async (_name, route) => {
    install();
    await expect(provideRoot(provideRouter([route]))).rejects.toThrow(new TypeError('@xaendar/router: the guards and redirects of the routes need withGuards() in provideRouter'));
  });

  it.each<[string, Route]>([
    ['a preload', { path: '', component: HomePage, preload: { value: () => 1 } }],
    ['a preload of a nested route', { path: '', children: [{ path: '', component: HomePage, preload: { value: () => 1 } }] }],
    ['a preload and a guard', { path: '', component: HomePage, canActivate: [() => true], preload: { value: () => 1 } }]
  ])('refuses a table declaring %s without withPreloads(), whose values no page would read', async (_name, route) => {
    const error = new TypeError('@xaendar/router: the preloads of the routes need withPreloads() in provideRouter');
    install();
    await expect(provideRoot(provideRouter([route]))).rejects.toThrow(error);
    disposeProviders(document);
    resetRoot();
    await expect(provideRoot(provideRouter([route], withGuards()))).rejects.toThrow(error);
  });

  it('starts with an empty list of preloads, which needs no feature', async () => {
    install();
    await provideRoot(provideRouter([{ path: '', component: HomePage, preload: {} }]));
    expect(inject(document, Router).preloaded()).toEqual({});
  });
});
