import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { DocsAppComponent } from './docs-app.xd.component';

// the texts are loaded by the guards of the routes, and reading them before that throws: the root starts the router
let docs: DocsRoot;
beforeAll(async () => {
  docs = await startDocs();
});

afterAll(() => stopDocs(docs));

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
