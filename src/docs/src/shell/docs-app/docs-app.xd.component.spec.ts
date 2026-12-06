import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { PagesService } from '../../core/pages/pages.service';
import { RouterService } from '../../core/router/router.service';
import { DocsAppComponent } from './docs-app.xd.component';

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  const router = new RouterService();
  const pages = new PagesService();
  await pages.loadInitialPage(router.path());
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: router }, { token: PagesService, value: pages }]);
});

afterAll(() => resetRoot());

/**
 * Waits for the templates to render the changes made.
 */
const rendered = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

describe('DocsAppComponent', () => {
  afterEach(() => destroyFixtures());

  it('tells whether the navigation is open on its button, and closes it with Escape, giving the focus back to the button', async () => {
    const app = createFixture(DocsAppComponent).element;
    const menu = app.shadowRoot!.querySelector('docs-topbar')!.shadowRoot!.querySelector<HTMLButtonElement>('.menu')!;
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    menu.click();
    await rendered();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(app.shadowRoot!.querySelector('.nav')!.classList.contains('nav--open')).toBe(true);

    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    app.shadowRoot!.querySelector('docs-sidenav')!.dispatchEvent(escape);
    await rendered();
    expect(escape.defaultPrevented).toBe(true);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(app.shadowRoot!.querySelector('docs-topbar')!.shadowRoot!.activeElement).toBe(menu);

    // Closed, Escape is left to the page
    const again = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true });
    app.dispatchEvent(again);
    expect(again.defaultPrevented).toBe(false);
  });
});
