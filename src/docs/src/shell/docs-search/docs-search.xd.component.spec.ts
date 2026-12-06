import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { RouterService } from '../../core/router/router.service';
import { DocsSearchComponent } from './docs-search.xd.component';

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  provideRoot([{ token: I18nService, value: i18n }, { token: RouterService, value: new RouterService() }]);
});

afterAll(() => resetRoot());

/**
 * Presses a key on the document, as the reader does outside of any field.
 */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event;
}

describe('DocsSearchComponent', () => {
  afterEach(() => destroyFixtures());

  it('focuses the search field when / is pressed, with Shift too as many keyboards type it', async () => {
    const root = createFixture(DocsSearchComponent).element.shadowRoot!;
    const field = root.querySelector('input')!;

    expect(press('a').defaultPrevented).toBe(false);
    expect(root.activeElement).toBeNull();
    expect(press('/', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(root.activeElement).toBeNull();

    expect(press('/', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(root.activeElement).toBe(field);
  });
});
