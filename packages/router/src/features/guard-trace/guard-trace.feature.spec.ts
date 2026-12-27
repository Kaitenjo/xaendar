// @vitest-environment happy-dom
import { disposeProviders, inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Router } from '../../models/router/router.model';
import { FakeNavigation } from '../../testing';
import type { GuardTrace } from '../../types/guard-trace.type';
import type { Route } from '../../types/route.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { withPreloads } from '../preloads/preloads.feature';
import { withGuardTrace } from './guard-trace.feature';

const ORIGIN = location.origin;

class HomePage extends HTMLElement {}
class AdminPage extends HTMLElement {}

const ADMIN: Route = {
  path: 'admin',
  canMatch: [() => true],
  children: [
    { path: '', component: HomePage, canDeactivate: [() => true] },
    { path: 'users/:id', component: AdminPage, canActivate: [() => Promise.resolve(true)], preload: { user: ({ params }) => ({ id: params.id }) } },
    { path: 'closed', component: AdminPage, canActivate: [() => false] },
    { path: 'moved', component: AdminPage, canActivate: [() => '/admin', () => true] },
    { path: 'sso', component: AdminPage, canActivate: [() => ({ path: '/admin', options: { replace: true } })] },
    { path: 'away', component: AdminPage, canActivate: [() => ({ url: 'https://sso.example.com/' })] },
    { path: 'broken', component: AdminPage, canActivate: [() => {
      throw new Error('down');
    }] },
    { path: 'slow', component: AdminPage, preload: { data: () => Promise.reject(new Error('timeout')) } }
  ]
};
const ROUTES: readonly Route[] = [{ path: '', component: HomePage, canActivate: [() => true] }, ADMIN];

/**
 * Starts a router on a fake Navigation API.
 *
 * @param trace - The feature tracing it.
 * @returns The router.
 */
async function start(trace: RouterFeature): Promise<Router> {
  (globalThis as { navigation?: unknown }).navigation = new FakeNavigation(`${ORIGIN}/`);
  await provideRoot(provideRouter(ROUTES, withPreloads(), trace));
  return inject(document, Router);
}

beforeAll(() => {
  loadSignals();
  customElements.define('guard-trace-home-page', HomePage);
  customElements.define('guard-trace-admin-page', AdminPage);
});

afterEach(() => {
  disposeProviders(document);
  resetRoot();
  delete (globalThis as { navigation?: unknown }).navigation;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('withGuardTrace()', () => {
  it('gives what each guard and preload answers, in the order they run, with the route and the URL guarded', async () => {
    const traces = new Array<GuardTrace>();
    const router = await start(withGuardTrace(trace => traces.push(trace)));
    // the first URL is guarded as any other: the route of the root is named by its path
    expect(traces.map(({ kind, path, url }) => [kind, path, url])).toEqual([['canActivate', '/', '/']]);

    traces.length = 0;
    expect(await router.navigate('/admin/users/7?tab=a#bio')).toBe('done');
    expect(traces.map(({ kind, path, name, url, result, error }) => [kind, path, name, url, result, error])).toEqual([
      ['canMatch', '/admin', undefined, '/admin/users/7?tab=a#bio', true, undefined],
      ['canActivate', '/admin/users/:id', undefined, '/admin/users/7?tab=a#bio', true, undefined],
      ['preload', '/admin/users/:id', 'user', '/admin/users/7?tab=a#bio', { id: '7' }, undefined]
    ]);
    expect(traces[0].route).toBe(ADMIN);
    // an answer given at once took no time, a promise is timed
    expect(traces[0].duration).toBe(0);
    expect(traces[1].duration).toBeGreaterThan(0);

    traces.length = 0;
    expect(await router.navigate('/admin')).toBe('done');
    expect(await router.navigate('/admin/moved')).toBe('redirected');
    expect(traces.map(({ kind, path, url, result }) => [kind, path, url, result])).toEqual([
      ['canMatch', '/admin', '/admin', true],
      ['canMatch', '/admin', '/admin/moved', true],
      ['canDeactivate', '/admin', '/admin/moved', true],
      // the guard redirecting ends the run: the next one is never called
      ['canActivate', '/admin/moved', '/admin/moved', '/admin']
    ]);
  });

  it('gives what a guard or a preload throws or rejects with, the error going on as without the trace', async () => {
    const traces = new Array<GuardTrace>();
    const router = await start(withGuardTrace(trace => traces.push(trace)));
    traces.length = 0;

    await expect(router.navigate('/admin/broken')).rejects.toThrow('down');
    await expect(router.navigate('/admin/slow')).rejects.toThrow('timeout');
    expect(traces.filter(trace => trace.kind !== 'canMatch').map(({ kind, name, result, error }) => [kind, name, result, String(error)])).toEqual([
      ['canActivate', undefined, undefined, 'Error: down'],
      ['preload', 'data', undefined, 'Error: timeout']
    ]);
  });

  it('reports the error of a function that throws, the guard answering as without the trace', async () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const failure = new Error('report');
    const router = await start(withGuardTrace(() => {
      throw failure;
    }));

    expect(await router.navigate('/admin/users/7')).toBe('done');
    expect(await router.navigate('/admin/closed')).toBe('blocked');
    expect(reported).toHaveBeenCalledWith(failure);
  });

  it('writes each answer to the console without a function', async () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now += 12.4);
    const router = await start(withGuardTrace());
    debug.mockClear();

    await router.navigate('/admin/users/7');
    await router.navigate('/admin/closed');
    await router.navigate('/admin/moved');
    await router.navigate('/admin/sso');
    vi.spyOn(location, 'assign').mockImplementation(() => {});
    await router.navigate('/admin/away');
    await router.navigate('/admin/broken').catch(() => undefined);

    expect(debug.mock.calls.map(([line]) => line as string).filter(line => !/canMatch|canDeactivate/.test(line))).toEqual([
      '[router] /admin/users/7: canActivate of "/admin/users/:id" → true (12 ms)',
      '[router] /admin/users/7: preload "user" of "/admin/users/:id" → loaded',
      '[router] /admin/closed: canActivate of "/admin/closed" → false',
      '[router] /admin/moved: canActivate of "/admin/moved" → redirect "/admin"',
      '[router] /admin/sso: canActivate of "/admin/sso" → redirect "/admin"',
      '[router] /admin/away: canActivate of "/admin/away" → redirect "https://sso.example.com/"',
      '[router] /admin/broken: canActivate of "/admin/broken" → threw Error: down'
    ]);
    expect(debug.mock.calls[0][0]).toBe('[router] /admin/users/7: canMatch of "/admin" → true');
  });
});
