import { _scope, _setExpressionInput } from '@xaendar/core';
import { createFixture, destroyFixtures, whenStable } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { DocsDemoComponent } from './docs-demo.xd.component';

// the texts are loaded at runtime, and reading them before that throws: the root gives a service holding them
beforeAll(async () => {
  const i18n = new I18nService();
  await i18n.load('en');
  provideRoot([{ token: I18nService, value: i18n }]);
});

afterAll(() => resetRoot());

/**
 * Mounts the component as the template of a page does, with its inputs bound.
 *
 * Mounting renders the frame, and happy-dom reports on stderr that it will not load its page: that is
 * expected, the frame is rendered with its attributes anyway. Tests that only need the address read the
 * computed signal instead, which the template binds, and mount nothing.
 */
function mount(name: string): DocsDemoComponent {
  return createFixture(DocsDemoComponent, { inputs: { name, heading: 'A demo' } }).element;
}

/**
 * Builds the component without rendering it, to read what it computes from its inputs.
 */
function create(name: string): DocsDemoComponent {
  const element = document.createElement('docs-demo');
  if (!(element instanceof DocsDemoComponent)) {
    throw new Error('docs-demo is not defined');
  }

  _setExpressionInput(_scope(null, { size: 7, nodes: 7 }), element, { name: 'name', value: () => name, setter: _setExpressionInput });
  return element;
}

describe('DocsDemoComponent', () => {
  afterEach(() => destroyFixtures());

  /*
    The page is named, and not only its folder: the dev server answers a request for a folder it has no page
    for with the index.html of the documentation, and the frame would show the documentation itself.
  */
  it('addresses the page of the application by its file name, not by its folder', () => {
    expect(create('react').src()).toBe('/demos/react/index.html');
    expect(create('next').src()).toBe('/demos/next/index.html');
  });

  it('renders a frame on that page, loaded only when the reader reaches it', () => {
    const frame = mount('vue').shadowRoot?.querySelector('iframe');

    expect(frame?.getAttribute('src')).toBe('/demos/vue/index.html');
    expect(frame?.getAttribute('loading')).toBe('lazy');
  });

  // the files are loaded by an effect of onInit, so this one needs a rendered component
  it('leaves the source files alone until they are asked for', async () => {
    const element = mount('react');

    expect(element.files()).toEqual([]);
    element.toggleCode();
    await vi.waitFor(() => expect(element.files().length).toBeGreaterThan(0));
    expect(element.files().map(file => file.name)).toContain('src/App.tsx');
    expect(element.current().code).toContain('onchanged');
  });

  it('shows the source files in tabs the arrows move through, each selecting its file in the panel it names', async () => {
    const element = mount('react');
    const root = element.shadowRoot!;
    element.toggleCode();
    await vi.waitFor(() => expect(root.querySelectorAll('[role="tab"]').length).toBeGreaterThan(1));
    await whenStable();
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panel = root.querySelector('[role="tabpanel"]')!;

    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 0)));
    expect(tabs.map(tab => tab.tabIndex)).toEqual(tabs.map((_, i) => i === 0 ? 0 : -1));
    expect(tabs.every(tab => tab.getAttribute('aria-controls') === panel.id)).toBe(true);
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);

    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await whenStable();
    expect(root.activeElement).toBe(tabs[1]);
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 1)));
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1]!.id);
    expect(element.current().name).toBe(tabs[1]!.textContent!.trim());
  });

  // Safari and Firefox on macOS do not focus a button clicked: the Tab key would come back to the tab focused before
  it('focuses a tab clicked, which the Tab key then reaches', async () => {
    const element = mount('react');
    const root = element.shadowRoot!;
    element.toggleCode();
    await vi.waitFor(() => expect(root.querySelectorAll('[role="tab"]').length).toBeGreaterThan(1));
    await whenStable();
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];

    tabs[1]!.click();
    await whenStable();
    expect(root.activeElement).toBe(tabs[1]);
    expect(tabs.map(tab => tab.getAttribute('tabindex'))).toEqual(tabs.map((_, i) => i === 1 ? '0' : '-1'));
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 1)));
  });
});
