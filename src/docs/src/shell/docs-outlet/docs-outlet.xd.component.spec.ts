import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';
import { DocsOutletComponent } from './docs-outlet.xd.component';

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them, and a
// router following the location from the home page, loaded before the outlet as the bootstrap does
beforeAll(async () => {
  location.hash = '';
  const i18n = new I18nService();
  await i18n.load('en');
  const router = new RouterService();
  const pages = new PagesService();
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
  afterEach(() => destroyFixtures());

  it('displays the not found page for the folder of a page that is not a path', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/home';

    await vi.waitFor(() => expect(heading(outlet)).toBe('Page not found'));
    expect(outlet.shadowRoot!.querySelector('page-not-found')).not.toBeNull();
  });
});
