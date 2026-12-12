import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';
import { DocsOutletComponent } from './docs-outlet.xd.component';

/**
 * The texts, the router and the modules of the pages, given to the root.
 */
let i18n: I18nService;
let router: RouterService;
let pages: PagesService;

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them, following
// the language of a router which follows the location from the home page, loaded before the outlet as the bootstrap does
beforeAll(async () => {
  location.hash = '';
  i18n = new I18nService();
  router = new RouterService();
  await i18n.start(router);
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

/**
 * Waits for the outlet to display a page, whose module the first load compiles.
 *
 * @param outlet - The outlet.
 * @param title - The text of the main heading of the page.
 */
async function displayed(outlet: DocsOutletComponent, title: string): Promise<void> {
  await vi.waitFor(() => expect(heading(outlet)).toBe(title), { timeout: 10_000 });
}

// the modules of the pages are compiled at their first load: up to ten seconds on a cold cache,
// with every spec running, beyond the default timeout of five seconds
describe('DocsOutletComponent', { timeout: 30_000 }, () => {
  afterEach(() => {
    destroyFixtures();
    vi.restoreAllMocks();
  });

  it('displays the not found page for the folder of a page that is not a path', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/home';

    await displayed(outlet, 'Page not found');
    expect(outlet.shadowRoot!.querySelector('page-not-found')).not.toBeNull();
    expect(document.title).toBe('Page not found — Xaendar');
  });

  it('keeps the page of a symbol displaying it while the module of the next page loads', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/reference/api/core/signals/signal';
    await displayed(outlet, 'signal');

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
    await displayed(outlet, 'Computed signals');
  });

  it('names the page displayed in the title of the document, in the current language', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/signals/computed';
    await displayed(outlet, 'Computed signals');
    expect(document.title).toBe('Computed signals — Xaendar');

    await i18n.load('it');
    expect(document.title).toBe('Signal derivati (computed) — Xaendar');
    await i18n.load('en');

    location.hash = '#/en/reference/api/core/signals/signal';
    await displayed(outlet, 'signal');
    expect(document.title).toBe('signal — Xaendar');
  });

  it('keeps on the home page the title the document of the site gives it, as the server renders it', async () => {
    document.title = 'Xaendar — The site';
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en';
    await vi.waitFor(() => expect(outlet.documentTitle()).toBe(''), { timeout: 10_000 });
    expect(document.title).toBe('Xaendar — The site');

    location.hash = '#/en/signals/computed';
    await displayed(outlet, 'Computed signals');
    expect(document.title).toBe('Computed signals — Xaendar');

    location.hash = '#/en';
    await vi.waitFor(() => expect(document.title).toBe('Xaendar — The site'), { timeout: 10_000 });
  });

  it('gives the focus to the page the reader moves to, and not to the one of the location the document was opened at', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    expect(outlet.getAttribute('tabindex')).toBe('-1');
    location.hash = '#/en/signals/effects';
    await displayed(outlet, 'Effects');
    outlet.blur();

    location.hash = '#/en/signals/untracked';
    await displayed(outlet, 'Reading without tracking');
    expect(document.activeElement).toBe(outlet);
    outlet.blur();

    vi.spyOn(router, 'hasNavigated').mockReturnValue(false);
    location.hash = '#/en/signals/options';
    await displayed(outlet, 'Signal options');
    expect(document.activeElement).not.toBe(outlet);
  });

  it('tells in place of the page that its module cannot be loaded, offering to reload the site, until a page is displayed', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/signals/overview';
    await displayed(outlet, 'Signals');
    outlet.blur();

    const error = new Error('Failed to fetch dynamically imported module');
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(pages, 'loadPage').mockRejectedValueOnce(error);
    location.hash = '#/en/signals/advanced';
    await vi.waitFor(() => expect(outlet.shadowRoot!.querySelector('[role="alert"]')).not.toBeNull());
    const alert = outlet.shadowRoot!.querySelector('[role="alert"]')!;
    expect(alert.querySelector('p')!.textContent.trim()).toBe('This page could not be loaded: the site may have been updated, or you are offline.');
    expect(outlet.ready()).toBe('signals/overview');
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(error);
    expect(document.activeElement).toBe(outlet);

    const reload = vi.spyOn(location, 'reload').mockImplementation(() => undefined);
    alert.querySelector('button')!.click();
    expect(reload).toHaveBeenCalledOnce();

    location.hash = '#/en/signals/overview';
    await displayed(outlet, 'Signals');
    expect(outlet.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
  });

  it('tells in place of the page that the texts of the language cannot be loaded, until they are', async () => {
    const outlet = createFixture(DocsOutletComponent).element;
    location.hash = '#/en/signals/overview';
    await displayed(outlet, 'Signals');

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(i18n, 'loadMessages').mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'));
    location.hash = '#/it/signals/overview';
    await vi.waitFor(() => expect(outlet.shadowRoot!.querySelector('[role="alert"] button')?.textContent.trim()).toBe('Reload'));

    location.hash = '#/en/signals/overview';
    await displayed(outlet, 'Signals');
    expect(outlet.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
  });
});
