import { _scope, _setExpressionInput } from '@xaendar/core';
import { createFixture, destroyFixtures, focus, press, whenStable } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadDemoFiles } from '../../core/sources/sources';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { DocsDemoComponent } from './docs-demo.xd.component';

// the texts are loaded by the guards of the routes, and reading them before that throws: the root starts the router
let root: DocsRoot;
beforeAll(async () => {
  root = await startDocs();
});

afterAll(() => stopDocs(root));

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
 * Shows the source files of a demo and waits for them. They are modules the server of Vite transforms, at their first
 * import slower than any timeout when every spec runs: the test imports the same modules, whose promises the import of
 * the component shares, then waits for the component to show them.
 */
async function showCode(element: DocsDemoComponent): Promise<void> {
  element.toggleCode();
  await loadDemoFiles(element.name());
  await whenStable();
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

// The first import of the source files, transformed by the server of Vite, is slow when every spec runs
describe('DocsDemoComponent', { timeout: 15_000 }, () => {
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
    await showCode(element);
    expect(element.files().length).toBeGreaterThan(0);
    expect(element.files().map(file => file.name)).toContain('src/App.tsx');
    expect(element.current().code).toContain('onchanged');
  });

  it('shows the source files in tabs the arrows move through, each selecting its file in the panel it names', async () => {
    const element = mount('react');
    const root = element.shadowRoot!;
    await showCode(element);
    expect(root.querySelectorAll('[role="tab"]').length).toBeGreaterThan(1);
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panel = root.querySelector('[role="tabpanel"]')!;

    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 0)));
    expect(tabs.map(tab => tab.tabIndex)).toEqual(tabs.map((_, i) => i === 0 ? 0 : -1));
    expect(tabs.every(tab => tab.getAttribute('aria-controls') === panel.id)).toBe(true);
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);

    focus(tabs[0]!);
    press('arrowright');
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
    await showCode(element);
    expect(root.querySelectorAll('[role="tab"]').length).toBeGreaterThan(1);
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];

    tabs[1]!.click();
    await whenStable();
    expect(root.activeElement).toBe(tabs[1]);
    expect(tabs.map(tab => tab.getAttribute('tabindex'))).toEqual(tabs.map((_, i) => i === 1 ? '0' : '-1'));
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 1)));
  });
});
