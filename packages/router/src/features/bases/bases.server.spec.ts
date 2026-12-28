import { inject, provideRoot, resetRoot } from '@xaendar/di';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Router, START, VIEWS } from '../../models/router/router.model';
import type { Route } from '../../types/route.type';
import type { ServerPage } from '../../types/server-page.type';
import { provideRouter } from '../../utils/provide-router/provide-router.utils';
import { switchBase } from '../../utils/switch-base/switch-base.utils';
import { withHead } from '../head/head.feature';
import { withBases } from './bases.feature';

const PAGE = Symbol.for('xaendar.page');
const CONNECTED = Symbol.for('xaendar.connected');
const DISPOSED = Symbol.for('xaendar.disposed');

const About = class {} as unknown as CustomElementConstructor;
const ROUTES: readonly Route[] = [{ path: 'about', component: About }, { path: 'old', component: About, canActivate: [() => '/about'] }];

const enter = vi.fn();
let owner: Node;

/**
 * Renders a request with the router, as `renderPage` does.
 *
 * @param url - The URL of the request.
 * @param base - The base of the page.
 * @returns The router and the page.
 */
async function render(url: string, base: string): Promise<{ readonly router: Router; readonly page: ServerPage }> {
  const page: ServerPage = { url, base, signal: undefined, state: {} };
  owner = { nodeType: 9, parentNode: null, [PAGE]: page } as unknown as Node;
  resetRoot();
  provideRoot(provideRouter(ROUTES, withBases({ en: '/en/', it: '/it/', root: '/' }, enter), withHead(({ url: href }) => ({ links: [{ rel: 'canonical', href }] }))));
  await (globalThis as unknown as Record<symbol, (node: object, run: (fn: () => unknown) => unknown) => unknown>)[CONNECTED](owner, fn => fn());
  return { router: inject(owner, Router), page };
}

beforeAll(() => {
  loadSignals();
});

afterEach(() => {
  (globalThis as unknown as Record<symbol, (node: object) => void>)[DISPOSED](owner);
  resetRoot();
});

describe('withBases() on the server', () => {
  it('renders the page under the base of its request, entering nothing', async () => {
    const { router, page } = await render('/it/about?x=1', '/it/');
    expect(page.status).toBe(200);
    expect(router.url()).toBe('/about?x=1');
    expect(router[VIEWS]()).toHaveLength(1);
    expect(router.href('/about')).toBe('/it/about');
    expect(page.links).toEqual([{ rel: 'canonical', href: 'http://localhost/it/about' }]);
    expect(router[START](owner)).toBeUndefined();
    expect(() => switchBase(router, 'en')).toThrow('The router navigates once started');
    expect(enter).not.toHaveBeenCalled();
  });

  it('answers 404 for an URL out of the base of the request, whatever the others, and keeps a redirect in it', async () => {
    expect((await render('/en/about', '/it/')).page.status).toBe(404);
    expect((await render('/it/old', '/it/')).page).toMatchObject({ status: 302, location: '/it/about' });
  });
});
