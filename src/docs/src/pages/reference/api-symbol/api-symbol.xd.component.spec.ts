import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../../core/i18n/i18n.service';
import { RouterService } from '../../../core/router/router.service';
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

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: new RouterService() }]);
});

afterAll(() => resetRoot());

// the texts of the symbols are compiled at their first load: up to ten seconds on a cold cache,
// with every spec running, beyond the default timeout of five seconds
describe('ReferenceApiSymbolPage', { timeout: 30_000 }, () => {
  afterEach(() => {
    destroyFixtures();
    vi.restoreAllMocks();
  });

  it('tells in place of the symbol that its texts cannot be loaded, offering to reload the site, and tries again at its next display', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fixture = createFixture(ReferenceApiSymbolPage, { inputs: { path: 'reference/api/core/signals/signal' } });
    const root = fixture.element.shadowRoot!;
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')).not.toBeNull());
    expect(root.querySelector('[role="alert"] p')!.textContent.trim()).toBe('This page could not be loaded: the site may have been updated, or you are offline.');
    expect(root.querySelector('h1')).toBeNull();
    expect(consoleError).toHaveBeenCalledOnce();

    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    expect(reload).toHaveBeenCalledOnce();

    // Another symbol, of another package, then the first one again
    texts.fail = false;
    fixture.setInputs({ path: 'reference/api/core/WebComponent' });
    await vi.waitFor(() => expect(root.querySelector('h1')?.textContent.trim()).toBe('WebComponent'), { timeout: 10_000 });
    fixture.setInputs({ path: 'reference/api/core/signals/signal' });
    await fixture.whenStable();
    await vi.waitFor(() => {
      expect(root.querySelector('h1')?.textContent.trim()).toBe('signal');
      expect(root.querySelector('.lead')!.textContent.trim()).not.toBe('');
    }, { timeout: 10_000 });
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
