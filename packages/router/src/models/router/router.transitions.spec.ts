// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeNavigation } from '../../testing';
import type { Route } from '../../types/route.type';
import { withGuards } from '../../features/guards/guards.feature';
import { withViewTransitions } from '../../features/view-transitions/view-transitions.feature';
import type { RouterFeature } from '../../types/router-feature.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { Router } from './router.model';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class UserPage extends HTMLElement {}

let navigation: FakeNavigation;

/**
 * The view transitions started: their types (`null` for a browser without types), and the path shown when the
 * update ran.
 */
let transitions: { types: readonly string[] | null, path: string }[];

/**
 * Starts a router on a fake Navigation API showing an URL.
 *
 * @param options - The options of the router.
 * @param routes - The routes.
 * @param path - The path shown.
 * @returns The router.
 */
async function start(features: readonly RouterFeature[] = [withViewTransitions({ onDemand: true })], routes: readonly Route[] = [
  { path: '', component: HomePage },
  { path: 'users/:id', component: UserPage }
], path = '/'): Promise<Router> {
  navigation = new FakeNavigation(ORIGIN + path);
  (globalThis as { navigation?: unknown }).navigation = navigation;
  await provideRoot(provideRouter(routes, withGuards(), ...features));
  return inject(document, Router);
}

/**
 * Gives the document view transitions, recording them: their `ready` rejected, as a transition skipped.
 *
 * @param withTypes - Whether the browser takes their types.
 */
function stubTransitions(withTypes = true): void {
  const start = (options: ViewTransitionUpdateCallback | StartViewTransitionOptions): ViewTransition => {
    const update = typeof options === 'function' ? options : options.update!;
    const record = { types: typeof options === 'function' ? null : [...options.types!], path: '' };
    transitions.push(record);
    const done = Promise.resolve().then(update).then(() => {
      record.path = inject(document, Router).path();
    });
    const skipped = Promise.reject(new DOMException('Skipped', 'AbortError'));
    return { updateCallbackDone: done, ready: skipped, finished: skipped } as unknown as ViewTransition;
  };
  Object.defineProperty(document, 'startViewTransition', { value: start, configurable: true });
  if (withTypes) {
    vi.stubGlobal('ViewTransition', Object.assign(function ViewTransition() {}, { prototype: { types: null } }));
  }
}

beforeAll(() => {
  loadSignals();
  customElements.define('transition-home-page', HomePage);
  customElements.define('transition-user-page', UserPage);
});

afterEach(() => {
  delete (document as { startViewTransition?: unknown }).startViewTransition;
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.unstubAllGlobals();
});

describe('Router view transitions', () => {
  it('animates the navigations with the option, the first URL excepted, typed by their kind', async () => {
    transitions = [];
    stubTransitions();
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    const router = await start([withViewTransitions()]);
    expect(transitions).toEqual([]);
    expect(await router.navigate('/users/1')).toBe('done');
    await router.navigate('/users/2', { replace: true });
    await navigation.reload().finished;
    await navigation.navigate(`${ORIGIN}/users/3`).finished;
    await navigation.traverse(0).finished;
    await navigation.traverse(1).finished;
    expect(transitions).toEqual([
      { types: ['xd-push'], path: '/users/1' },
      { types: ['xd-replace'], path: '/users/2' },
      { types: ['xd-reload'], path: '/users/2' },
      { types: ['xd-push'], path: '/users/3' },
      { types: ['xd-traverse', 'xd-back'], path: '/' },
      { types: ['xd-traverse', 'xd-forward'], path: '/users/2' }
    ]);
    expect([navigation.scrolls.length, scrollTo.mock.calls.length]).toEqual([3, 3]);
  });

  it('lets navigate decide per call', async () => {
    transitions = [];
    stubTransitions();
    const off = await start();
    await off.navigate('/users/1');
    await off.navigate('/users/2', { viewTransition: true });
    expect(transitions).toEqual([{ types: ['xd-push'], path: '/users/2' }]);
    disposeProviders(document);
    resetRoot();
    transitions = [];
    const on = await start([withViewTransitions()]);
    await on.navigate('/users/1', { viewTransition: false });
    expect(transitions).toEqual([]);
  });

  it('animates a navigation guarded once issued again, and a move in the history guarded in place', async () => {
    transitions = [];
    stubTransitions();
    const routes: Route[] = [
      { path: '', component: HomePage, canActivate: [async () => true] },
      { path: 'users/:id', component: UserPage, canActivate: [async () => true] }
    ];
    const router = await start([withViewTransitions({ onDemand: true })], routes);
    expect(await router.navigate('/users/1', { viewTransition: true })).toBe('done');
    disposeProviders(document);
    resetRoot();
    const guarded = await start([withViewTransitions()], routes);
    await guarded.navigate('/users/1');
    await navigation.traverse(0).finished;
    expect(transitions).toEqual([
      { types: ['xd-push'], path: '/users/1' },
      { types: ['xd-push'], path: '/users/1' },
      { types: ['xd-traverse', 'xd-back'], path: '/' }
    ]);
  });

  it('starts a view transition without types where the browser takes none, and none where it has none', async () => {
    transitions = [];
    stubTransitions(false);
    const router = await start([withViewTransitions()]);
    await router.navigate('/users/1');
    expect(transitions).toEqual([{ types: null, path: '/users/1' }]);
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    expect(await router.navigate('/users/2')).toBe('done');
    expect(router.path()).toBe('/users/2');
    expect(transitions.length).toBe(1);
  });

  it('shows nothing of a navigation superseded before its transition updates the page', async () => {
    const updates = new Array<ViewTransitionUpdateCallback>();
    const begin = (options: StartViewTransitionOptions): ViewTransition => {
      updates.push(options.update!);
      const never = new Promise<void>(() => undefined);
      return { updateCallbackDone: never, ready: never, finished: never } as unknown as ViewTransition;
    };
    Object.defineProperty(document, 'startViewTransition', { value: begin, configurable: true });
    vi.stubGlobal('ViewTransition', Object.assign(function ViewTransition() {}, { prototype: { types: null } }));
    const router = await start([withViewTransitions()]);
    void router.navigate('/users/1');
    await vi.waitFor(() => expect(updates).toHaveLength(1));
    void router.navigate('/users/2');
    await vi.waitFor(() => expect(updates).toHaveLength(2));
    await updates[0]();
    expect(router.path()).toBe('/');
    await updates[1]();
    expect(router.path()).toBe('/users/2');
  });
});
