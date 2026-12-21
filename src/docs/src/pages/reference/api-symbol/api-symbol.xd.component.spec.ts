import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { startDocs, stopDocs, type DocsRoot } from '../../../testing/docs-root';
import { ReferenceApiSymbolPage } from './api-symbol.xd.component';

/**
 * Whether the English texts of `@xaendar/core/signals` fail to load, as when the site was updated since the document
 * was opened, or the reader is offline.
 */
const texts = vi.hoisted(() => ({ fail: true }));

vi.mock('../../../i18n/api/en/core-signals.json', async importOriginal => {
  if (texts.fail) {
    throw new Error('Failed to fetch dynamically imported module');
  }

  return importOriginal();
});

// the guard of the page loads the texts of the symbol before it shows: the first one fails
let docs: DocsRoot;
beforeAll(async () => {
  docs = await startDocs('/en/reference/api/core/signals/signal');
});

afterAll(() => stopDocs(docs));

// the texts of the symbols are compiled at their first load: up to ten seconds on a cold cache,
// with every spec running, beyond the default timeout of five seconds
describe('ReferenceApiSymbolPage', { timeout: 30_000 }, () => {
  afterEach(() => {
    destroyFixtures();
    vi.restoreAllMocks();
  });

  it('shows the error page when the texts of the symbol cannot be loaded, and loads them again at the next navigation', async () => {
    expect(docs.docsRouter.error()).toBeInstanceOf(Error);
    expect(docs.docsRouter.matches()).toEqual([]);

    // The page itself, as the first page of the browser shows it without running the guard: it offers to reload
    const missing = createFixture(ReferenceApiSymbolPage);
    await missing.whenStable();
    const alert = missing.element.shadowRoot!.querySelector('docs-load-error')!.shadowRoot!.querySelector('[role="alert"]')!;
    expect(alert.querySelector('p')!.textContent.trim()).toBe('This page could not be loaded: the site may have been updated, or you are offline.');
    expect(missing.element.shadowRoot!.querySelector('h1')).toBeNull();
    missing.destroy();

    texts.fail = false;
    expect(await docs.router.navigate('reference/api/core/WebComponent')).toBe('done');
    expect(docs.docsRouter.error()).toBeUndefined();
    const fixture = createFixture(ReferenceApiSymbolPage);
    const root = fixture.element.shadowRoot!;
    await fixture.whenStable();
    expect(root.querySelector('h1')?.textContent.trim()).toBe('WebComponent');

    expect(await docs.router.navigate('reference/api/core/signals/signal')).toBe('done');
    await fixture.whenStable();
    expect(root.querySelector('h1')?.textContent.trim()).toBe('signal');
    expect(root.querySelector('.lead')!.textContent.trim()).not.toBe('');
  });

  it('shows nothing of a symbol for a path naming none', async () => {
    expect(await docs.router.navigate('reference/api/core/Missing')).toBe('done');
    expect(docs.docsRouter.matches().at(-1)!.status).toBe(404);
    const fixture = createFixture(ReferenceApiSymbolPage);
    await fixture.whenStable();
    expect(fixture.element.shadowRoot!.querySelector('.symbol-name')).toBeNull();
    expect(fixture.element.shadowRoot!.querySelector('h1')!.textContent.trim()).toBe('No symbol has this name');
  });
});
