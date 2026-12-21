import { afterEach, describe, expect, it, vi } from 'vitest';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { RouterService } from './router.service';

describe('RouterService', { timeout: 30_000 }, () => {
  let docs: DocsRoot | undefined;

  afterEach(() => {
    if (docs) {
      stopDocs(docs);
      docs = undefined;
    }
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('reads the language and the page from the path, the home page and the pages of no language included', async () => {
    docs = await startDocs('/it/reference/api/core/signals/signal');
    expect(docs.router.lang()).toBe('it');
    expect(docs.router.path()).toBe('reference/api/core/signals/signal');
    expect(docs.router.navPath()).toBe('reference/api');
    expect(docs.router.href('signals/computed')).toBe('/it/signals/computed');
    expect(docs.router.href('', 'en')).toBe('/en');
    expect(docs.router.pathOf('signals/computed')).toBe('/it/signals/computed');
    expect(docs.router.pathOf('', 'en')).toBe('/en');

    expect(await docs.router.navigate('', 'en')).toBe('done');
    expect(docs.router.lang()).toBe('en');
    expect(docs.router.path()).toBe('');

    expect(await docs.docsRouter.navigate('/missing/page')).toBe('done');
    expect(docs.router.lang()).toBe('en');
    expect(docs.docsRouter.matches().at(-1)!.status).toBe(404);
  });

  it('scrolls to the top of each page the reader moves to, not on a switch of language, which it remembers', async () => {
    docs = await startDocs('/en/signals/computed');
    expect(RouterService.storedLang()).toBeUndefined();

    expect(await docs.router.switchLang('it')).toBe('done');
    expect(docs.router.lang()).toBe('it');
    expect(docs.router.path()).toBe('signals/computed');
    expect(docs.navigation.scrolls).toEqual([]);
    expect(RouterService.storedLang()).toBe('it');

    expect(await docs.router.navigate('signals/effects')).toBe('done');
    expect(docs.router.path()).toBe('signals/effects');
    expect(docs.navigation.scrolls).toEqual([new URL('/it/signals/effects', location.origin).href]);
  });

  it('switches the language when the storage is unavailable, and reads no language from it', async () => {
    docs = await startDocs('/en');
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    expect(await docs.router.switchLang('it')).toBe('done');
    expect(docs.router.lang()).toBe('it');
    expect(RouterService.storedLang()).toBeUndefined();
  });

  it('follows the path of the document when the router cannot run, each navigation loading its page', async () => {
    docs = await startDocs('/en');
    history.replaceState(null, '', '/it/reference/api/core/signals/signal');
    docs.router.followLocation();
    expect(docs.router.lang()).toBe('it');
    expect(docs.router.path()).toBe('reference/api/core/signals/signal');
    expect(docs.router.navPath()).toBe('reference/api');

    const assign = vi.spyOn(location, 'assign').mockImplementation(() => undefined);
    expect(await docs.router.switchLang('en')).toBe('done');
    expect(assign).toHaveBeenCalledExactlyOnceWith('/en/reference/api/core/signals/signal');
    expect(docs.navigation.currentEntry!.url).toBe(new URL('/en', location.origin).href);
    history.replaceState(null, '', '/');
  });
});
