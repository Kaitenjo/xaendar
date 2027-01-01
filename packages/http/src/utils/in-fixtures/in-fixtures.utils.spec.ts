// @vitest-environment happy-dom
import { DIToken, inject, provideRoot, resetRoot } from '@xaendar/di';
import type { EffectOwner, Resource } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { withInterceptors } from '../../features/with-interceptors/with-interceptors.feature';
import { HttpClient } from '../../models/http-client/http-client.model';
import type { HttpInterceptor } from '../../types/http-interceptor.type';
import { provideHttp } from '../provide-http/provide-http.utils';
import { httpRequest } from '../http-request/http-request.utils';
import { inFixtures } from './in-fixtures.utils';

const flags = vi.hoisted(() => ({ server: false, dev: true }));
vi.mock('../build-flags/build-flags.utils', () => ({
  get SERVER() {
    return flags.server;
  },
  HYDRATION: false,
  DEV: false,
  SITE_ORIGIN: undefined
}));
vi.mock('../dev-mode/dev-mode.util', () => ({
  get DEV_MODE() {
    return flags.dev;
  }
}));

/**
 * The providers `createFixture` of `@xaendar/core/testing` writes for the component of a fixture.
 */
type Fixture = { readonly providers: readonly unknown[], readonly injectors: Map<unknown, Disposable> };

const fixtures = (globalThis as unknown as Record<symbol, Map<Node, Fixture>>)[Symbol.for('xaendar.fixtureProviders')];
const USER = new DIToken<string>('USER', { factory: () => 'real' });
const resources = new Array<Resource<unknown>>();

/**
 * Mounts an element, the component of a fixture when providers are given.
 */
function mount(providers?: readonly unknown[], parent: ParentNode & Node = document.body): HTMLElement {
  const element = document.createElement('div');
  if (providers) {
    fixtures.set(element, { providers, injectors: new Map() });
  }

  parent.appendChild(element);
  return element;
}

/**
 * Loads an `httpRequest()` of an element.
 */
async function load(element: HTMLElement): Promise<unknown> {
  // An owner running its effects at once, as a component connected
  const { effect } = await import('@xaendar/reactivity');
  const owner = Object.assign(element, { effect, onDestroy: () => undefined }) as unknown as EffectOwner;
  const loaded = httpRequest(() => 'api/a', { owner });
  resources.push(loaded);
  await vi.waitFor(() => expect(loaded.status()).toBe('resolved'));
  return loaded();
}

/**
 * An interceptor answering with a name and the user it injects.
 */
function answering(name: string): HttpInterceptor {
  return (_, __, { inject: injectFor }) => Promise.resolve(Response.json(`${name}, ${injectFor(USER)}`));
}

beforeAll(() => loadSignals());

beforeEach(() => vi.stubGlobal('fetch', () => Promise.resolve(Response.json('network'))));

afterEach(() => {
  resources.splice(0).forEach(loaded => loaded[Symbol.dispose]());
  for (const [element, { injectors }] of fixtures) {
    fixtures.delete(element);
    injectors.forEach(injector => injector[Symbol.dispose]());
  }

  document.body.replaceChildren();
  resetRoot();
  vi.unstubAllGlobals();
  Object.assign(flags, { server: false, dev: true });
});

describe('provideHttp among the providers of a fixture', () => {
  it.each([false, true])('answers the client and the httpRequest() of its component and of the subtree, which find the services of the list (server: %s)', async server => {
    flags.server = server;
    await provideRoot([...provideHttp(withInterceptors([answering('root')]))]);
    const host = mount([...provideHttp(withInterceptors([answering('fixture')])), { token: USER, value: 'fake' }]);
    const below = mount(undefined, mount(undefined, host).attachShadow({ mode: 'open' }));
    const outside = mount();

    for (const element of [host, below]) {
      expect(await inject(element, HttpClient).json('api/a')).toBe('fixture, fake');
      expect(await load(element)).toBe('fixture, fake');
    }

    expect(inject(host, HttpClient)).toBe(inject(below, HttpClient));
    for (const element of [outside, document]) {
      expect(await inject(element, HttpClient).json('api/a')).toBe('root, real');
    }

    expect(await load(outside)).toBe('root, real');
  });

  it('gives each fixture its own, without anything at the root', async () => {
    const [one, other] = ['one', 'other'].map(name => mount([...provideHttp(withInterceptors([answering(name)]))]));
    const nested = mount([...provideHttp(withInterceptors([answering('nested')]))], one);
    expect(await Promise.all([one, other, nested].map(element => inject(element, HttpClient).json('a')))).toEqual(['one, real', 'other, real', 'nested, real']);
    expect(await inject(document, HttpClient).json('a')).toBe('network');
  });

  it('leaves a client of the list in its place, and the root to a list without provideHttp', async () => {
    await provideRoot([...provideHttp(withInterceptors([answering('root')]))]);
    const fake = { json: () => Promise.resolve('fake client') };
    const replaced = mount([...provideHttp(withInterceptors([answering('fixture')])), { token: HttpClient, value: fake }]);
    expect(await inject(replaced, HttpClient).json('a')).toBe('fake client');
    expect(await load(replaced)).toBe('fixture, real');
    const plain = mount([{ token: USER, value: 'fake' }]);
    expect(await inject(plain, HttpClient).json('a')).toBe('root, real');
    expect(await load(plain)).toBe('root, real');
  });

  it('is nothing in a build for production', async () => {
    flags.dev = false;
    const token = inFixtures(new DIToken<string>('TOKEN'));
    expect(Object.getOwnPropertySymbols(token)).toEqual([]);
    await provideRoot([...provideHttp(withInterceptors([answering('root')]))]);
    expect(await load(mount([...provideHttp()]))).toBe('root, real');
  });
});
