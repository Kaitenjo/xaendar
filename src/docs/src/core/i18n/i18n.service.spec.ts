import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterService } from '../router/router.service';
import { I18nService } from './i18n.service';

/**
 * Waits for the browser to tell that the hash of the location changed, and for the texts to be loaded.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

// the texts of a language are compiled at their first load: up to ten seconds on a cold cache,
// with every spec running, beyond the default timeout of five seconds
describe('I18nService', { timeout: 30_000 }, () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps the texts and the language of the document when the ones of another language cannot be loaded, and tries again at the next switch', async () => {
    location.hash = '#/en';
    await settled();
    const router = new RouterService();
    router.followLocation();
    const i18n = new I18nService();
    await i18n.start(router);
    await settled();
    const english = i18n.translations();
    expect(document.documentElement.lang).toBe('en');
    expect(i18n.failed()).toBe(false);

    const error = new Error('Failed to fetch dynamically imported module');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(i18n['_sources'], 'it').mockRejectedValueOnce(error);
    router.switchLang('it');
    await settled();
    expect(i18n.translations()).toBe(english);
    expect(document.documentElement.lang).toBe('en');
    expect(i18n.failed()).toBe(true);
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(error);

    router.switchLang('en');
    await settled();
    expect(i18n.failed()).toBe(false);

    router.switchLang('it');
    await vi.waitFor(() => expect(i18n.translations().nav.back).toBe('Tutte le sezioni'), { timeout: 10_000 });
    expect(document.documentElement.lang).toBe('it');
    expect(i18n.failed()).toBe(false);
  });
});
