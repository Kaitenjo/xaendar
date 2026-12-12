import { createFixture, destroyFixtures, whenStable } from '@xaendar/core/testing';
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
 * Creates the search, focuses its field and types a query in it, then waits for the results, those of the API reference
 * included.
 */
async function search(query: string): Promise<{ root: ShadowRoot; field: HTMLInputElement }> {
  const root = createFixture(DocsSearchComponent).element.shadowRoot!;
  const field = root.querySelector('input')!;
  field.focus();
  await import('../../pages/reference/api/api.data');
  field.value = query;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  await whenStable();
  return { root, field };
}

/**
 * Dispatches a mouse event on a result, as the reader's mouse does, and tells whether the default action of the event was
 * left to the browser by the time it leaves the result. The test cancels it then, as happy-dom would follow the link
 * whatever button or key was pressed.
 */
async function mouse(link: HTMLAnchorElement, type: string, init: MouseEventInit = {}): Promise<boolean> {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
  let leftToBrowser = false;
  link.parentElement!.addEventListener(type, () => {
    leftToBrowser = !event.defaultPrevented;
    event.preventDefault();
  }, { once: true });
  link.dispatchEvent(event);
  await whenStable();
  return leftToBrowser;
}

/**
 * Presses a key on the document, as the reader does outside of any field.
 */
function press(key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true, ...init });
  document.body.dispatchEvent(event);
  return event;
}

describe('DocsSearchComponent', () => {
  afterEach(() => {
    destroyFixtures();
    location.hash = '';
  });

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

  it('opens a result clicked with the main button in this tab, and leaves the other buttons and modifier keys to the link', async () => {
    const { root, field } = await search('signal');
    const link = root.querySelector<HTMLAnchorElement>('.result')!;
    const href = link.getAttribute('href')!;

    // A right or a middle mousedown only keeps the focus in the field: the list stays for the menu or the click
    for (const button of [2, 1]) {
      expect(await mouse(link, 'mousedown', { button })).toBe(false);
      expect(location.hash).toBe('');
      expect(root.querySelector('[role="listbox"]')).not.toBeNull();
    }

    for (const init of [{ button: 1 }, { button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }]) {
      expect(await mouse(link, 'click', init)).toBe(true);
      expect(location.hash).toBe('');
      expect(field.value).toBe('signal');
      expect(root.querySelector('[role="listbox"]')).not.toBeNull();
    }

    expect(await mouse(link, 'click', { button: 0 })).toBe(false);
    expect(location.hash).toBe(href);
    expect(field.value).toBe('');
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });

  it('is a combobox whose active option the arrow keys move through', async () => {
    const { root, field } = await search('signal');
    const listbox = root.querySelector('[role="listbox"]')!;
    const options = [...listbox.querySelectorAll('[role="option"]')];
    const selected = (): string[] => options.filter(option => option.getAttribute('aria-selected') === 'true').map(option => option.id);

    expect(field.getAttribute('role')).toBe('combobox');
    expect(field.getAttribute('aria-expanded')).toBe('true');
    expect(field.getAttribute('aria-controls')).toBe(listbox.id);
    expect(options.length).toBeGreaterThan(1);
    expect(options.every(option => option.getAttribute('aria-selected') !== null)).toBe(true);
    expect(selected()).toEqual([field.getAttribute('aria-activedescendant')]);
    expect(root.getElementById(field.getAttribute('aria-activedescendant')!)).toBe(options[0]);

    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await whenStable();
    expect(selected()).toEqual([options[1]!.id]);
    expect(field.getAttribute('aria-activedescendant')).toBe(options[1]!.id);

    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await whenStable();
    expect(root.querySelector('[role="listbox"]')).toBeNull();
    expect(field.getAttribute('aria-expanded')).toBe('false');
    expect(field.hasAttribute('aria-controls')).toBe(false);
    expect(field.hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('tells that nothing matches outside of a list, which the field does not control', async () => {
    const { root, field } = await search('zzqqzzqq');

    expect(root.querySelector('[role="listbox"]')).toBeNull();
    expect(root.querySelector('[role="status"]')?.textContent).toBe('No pages found');
    expect(field.getAttribute('aria-expanded')).toBe('false');
    expect(field.hasAttribute('aria-controls')).toBe(false);
    expect(field.hasAttribute('aria-activedescendant')).toBe(false);
  });
});
