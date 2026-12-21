import { afterEach, describe, expect, it, vi } from 'vitest';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { MESSAGE_SOURCES } from './messages';

// the texts of a language are compiled at their first load: up to ten seconds on a cold cache,
// with every spec running, beyond the default timeout of five seconds
describe('I18nService', { timeout: 30_000 }, () => {
  let docs: DocsRoot | undefined;

  afterEach(() => {
    if (docs) {
      stopDocs(docs);
      docs = undefined;
    }
    vi.restoreAllMocks();
  });

  it('throws while no texts are loaded, as when the ones of the first path cannot be', async () => {
    const error = new Error('Failed to fetch dynamically imported module');
    vi.spyOn(MESSAGE_SOURCES, 'it').mockRejectedValueOnce(error);
    docs = await startDocs('/it/signals/computed');
    expect(docs.docsRouter.error()).toBe(error);
    expect(() => docs!.i18n.translations()).toThrow('The texts of the documentation are read before being loaded');
  });

  it('gives the texts of the language of the route, and keeps the ones loaded while the ones of another language cannot be', async () => {
    docs = await startDocs('/en/signals/computed');
    const english = docs.i18n.translations();
    expect(english.nav.back).toBe('All sections');

    const error = new Error('Failed to fetch dynamically imported module');
    vi.spyOn(MESSAGE_SOURCES, 'it').mockRejectedValueOnce(error);
    expect(await docs.router.switchLang('it')).toBe('error');
    expect(docs.docsRouter.error()).toBe(error);
    expect(docs.i18n.translations()).toBe(english);

    // The error page is at the path of the language: the reader goes back, then switches again
    expect(await docs.router.switchLang('en')).toBe('done');
    expect(await docs.router.switchLang('it')).toBe('done');
    expect(docs.router.lang()).toBe('it');
    expect(docs.i18n.translations().nav.back).toBe('Tutte le sezioni');
  });
});
