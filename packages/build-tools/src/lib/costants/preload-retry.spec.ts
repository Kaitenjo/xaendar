import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRELOAD_RETRY_CODE } from './preload-retry';

describe('PRELOAD_RETRY_CODE', () => {
  const page = new EventTarget();
  const fetch = vi.fn((_url: string, _options: RequestInit) => Promise.reject(new Error('offline')));
  const querySelectorAll = vi.fn(() => [{ href: '/index.js' }, { href: '/root.js' }]);

  beforeEach(() => {
    vi.stubGlobal('addEventListener', page.addEventListener.bind(page));
    vi.stubGlobal('document', { querySelectorAll });
    vi.stubGlobal('fetch', fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * Tells the page an element failed to load.
   */
  const fail = (element: object): boolean => page.dispatchEvent(Object.defineProperty(new Event('error'), 'target', { value: element }));

  it('asks again, past the cache, for the modules whose preload failed, the ones of the page once an import() fails', async () => {
    await import(`data:text/javascript,${encodeURIComponent(PRELOAD_RETRY_CODE)}`);
    fail({ rel: 'stylesheet', href: '/a.css' });
    fail({});
    expect(fetch).not.toHaveBeenCalled();

    fail({ rel: 'modulepreload', href: '/lazy.js' });
    expect(fetch.mock.calls).toEqual([['/lazy.js', { cache: 'reload' }]]);

    page.dispatchEvent(new Event('vite:preloadError'));
    page.dispatchEvent(new Event('vite:preloadError'));
    expect(querySelectorAll).toHaveBeenCalledExactlyOnceWith('link[rel="modulepreload"]:not([as])');
    expect(fetch.mock.calls.slice(1)).toEqual([['/index.js', { cache: 'reload' }], ['/root.js', { cache: 'reload' }]]);
  });
});
