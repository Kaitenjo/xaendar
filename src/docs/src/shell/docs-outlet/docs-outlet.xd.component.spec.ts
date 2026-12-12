import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';
import { DocsOutletComponent } from './docs-outlet.xd.component';

/**
 * The modules of the pages, given to the root.
 */
let pages: PagesService;

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them, and a
// router following the location from the home page, loaded before the outlet as the bootstrap does
beforeAll(async () => {
  location.hash = '';
  const i18n = new I18nService();
  await i18n.load('en');
  const router = new RouterService();
  pages = new PagesService();
  await pages.loadInitialPage(router.path());
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: router }, { token: PagesService, value: pages }]);
  router.followLocation();
});

afterAll(() => resetRoot());

/**
 * Reads the main heading of the page the outlet displays.
 *
 * @param outlet - The outlet.
 * @returns The text of the heading, `undefined` when no defined page is displayed.
 */
function heading(outlet: DocsOutletComponent): string | undefined {
  return outlet.shadowRoot!.firstElementChild?.shadowRoot?.querySelector('h1')?.textContent.trim();
}

describe('DocsOutletComponent', () => {
  afterEach(() => {
    destroyFixtures();
    vi.restoreAllMocks();
  });

  it('displays the not found page for the folder of a page that is not a path', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/home';

    await vi.waitFor(() => expect(heading(outlet)).toBe('Page not found'));
    expect(outlet.shadowRoot!.querySelector('page-not-found')).not.toBeNull();
  });

  it('keeps the page of a symbol displaying it while the module of the next page loads', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/reference/api/core/signals/signal';
    await vi.waitFor(() => expect(heading(outlet)).toBe('signal'));

    const { promise, resolve } = Promise.withResolvers<void>();
    const loadPage = pages.loadPage.bind(pages);
    vi.spyOn(pages, 'loadPage').mockImplementationOnce(async target => {
      await promise;
      await loadPage(target);
    });
    location.hash = '#/en/signals/computed';
    await new Promise(resolveTimeout => setTimeout(resolveTimeout));
    expect(heading(outlet)).toBe('signal');
    expect(outlet.shadowRoot!.querySelector('page-reference-api-symbol')!.shadowRoot!.querySelector('.eyebrow')).toBeNull();

    resolve();
    await vi.waitFor(() => expect(heading(outlet)).toBe('Computed signals'));
  });
});
