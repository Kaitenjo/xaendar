import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HttpInterceptor } from '../../types/http-interceptor.type';

vi.mock('../build-flags/build-flags.utils', () => ({ SERVER: false, HYDRATION: false, DEV: false, SITE_ORIGIN: undefined }));

const fetched = new Array<Request>();
const disposers = new Array<() => void>();

/**
 * Evaluates the package again, as a page loading the application does.
 */
async function loadPage(): Promise<typeof import('../../public-api') & { readonly di: typeof import('@xaendar/di') }> {
  vi.resetModules();
  return { ...await import('../../public-api'), di: await import('@xaendar/di') };
}

/**
 * Loads a resource of the document of the page and gives it once settled.
 */
async function load({ httpResource }: Pick<typeof import('../../public-api'), 'httpResource'>, url: string): Promise<unknown> {
  const loaded = httpResource<unknown>(() => url, { owner: null });
  disposers.push(() => loaded[Symbol.dispose]());
  loaded();
  await vi.waitFor(() => expect(loaded.isLoading()).toBe(false));
  return loaded();
}

const marking: HttpInterceptor = (request, next, { inject, credentialed }) => {
  const headers = new Headers(request.headers);
  headers.set('x-marked', String([typeof inject, credentialed]));
  return next(new Request(request, { headers }));
};

beforeAll(() => {
  loadSignals();
});

beforeEach(() => {
  vi.stubGlobal('document', { nodeType: 9, parentNode: null, ownerDocument: null, baseURI: 'https://shop.example/', location: { origin: 'https://shop.example' } });
  vi.stubGlobal('fetch', vi.fn((request: Request) => {
    fetched.push(request);
    return Promise.resolve(Response.json(request.headers.get('x-marked')));
  }));
});

afterEach(() => {
  for (const dispose of disposers.splice(0)) {
    dispose();
  }

  vi.unstubAllGlobals();
  fetched.length = 0;
});

describe('httpResource in the browser', () => {
  it('sends its requests without provideHttp', async () => {
    const page = await loadPage();
    expect(await load(page, 'api/a')).toBeNull();
    expect(fetched.map(({ url }) => url)).toEqual(['https://shop.example/api/a']);
  });

  it('sends them through the interceptors provideHttp gives', async () => {
    const page = await loadPage();
    await page.di.provideRoot([...page.provideHttp(page.withInterceptors([marking]))]);
    expect(await load(page, 'api/a')).toBe('function,true');
    expect(await load(page, 'https://other.example/a')).toBe('function,false');
  });

  it('has provideRoot refuse the options given after its first request, which went without them', async () => {
    const page = await loadPage();
    await load(page, 'api/a');
    expect(() => page.di.provideRoot([...page.provideHttp(page.withInterceptors([marking]))])).toThrow('HttpOptions');
    // Once the root is reset, the options given again are the ones of the next request
    page.di.resetRoot();
    await page.di.provideRoot([...page.provideHttp(page.withInterceptors([marking]))]);
    expect(await load(page, 'api/b')).toBe('function,true');
  });

  it('takes the options given once the root is reset, after a request which went without them', async () => {
    const page = await loadPage();
    await load(page, 'api/a');
    page.di.resetRoot();
    await page.di.provideRoot([...page.provideHttp(page.withInterceptors([marking]))]);
    expect(await load(page, 'api/b')).toBe('function,true');
  });

  it('takes the options after a request of another document, whose root is its own', async () => {
    const page = await loadPage();
    const other = { nodeType: 9, parentNode: null, ownerDocument: null, baseURI: 'https://frame.example/' } as unknown as Document;
    const { scopeOf } = await import('./scope.utils');
    expect(scopeOf(other).document).toBe(other);
    await expect(page.di.provideRoot([...page.provideHttp()])).resolves.toBeUndefined();
  });
});
