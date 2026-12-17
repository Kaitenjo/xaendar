import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { startDocs, stopDocs, type DocsRoot } from '../../testing/docs-root';
import { DocsExampleComponent } from './docs-example.xd.component';

// the texts are loaded by the guards of the routes, and reading them before that throws: the root starts the router
let root: DocsRoot;
beforeAll(async () => {
  root = await startDocs();
});

afterAll(() => stopDocs(root));

/**
 * Mounts an example and waits for its source files.
 */
async function mount() {
  const fixture = createFixture(DocsExampleComponent, { inputs: { name: 'signals/overview/counter' } });
  const root = fixture.element.shadowRoot!;
  // the sources are imported through the server of Vite, slower than the default second when every spec runs
  await vi.waitFor(() => expect(root.querySelector('.tab')).not.toBeNull(), { timeout: 10_000 });
  const list = root.querySelector<HTMLElement>('.tabs')!;
  const separator = root.querySelector<HTMLElement>('.splitter')!;
  // happy-dom lays nothing out
  Object.defineProperty(list, 'offsetWidth', { value: 200 });
  Object.defineProperty(separator.parentElement, 'offsetWidth', { value: 800 });
  separator.setPointerCapture = () => undefined;
  return { fixture, root, list, separator };
}

/**
 * Presses the separator at 200 pixels and drags it to a position.
 */
function drag(separator: HTMLElement, to: number): void {
  separator.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientX: 200, pointerId: 1 }));
  separator.dispatchEvent(new PointerEvent('pointermove', { clientX: to, pointerId: 1 }));
  separator.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 1 }));
}

describe('DocsExampleComponent', { timeout: 15_000 }, () => {
  afterEach(() => destroyFixtures());

  it('gives each file an icon of its language', async () => {
    const { root } = await mount();
    const langs = [...root.querySelectorAll('.icon')].map(icon => icon.getAttribute('data-lang'));
    expect(langs).toContain('ts');
    expect(langs).toContain('html');
  });

  it('compacts the file list on a double click of the separator, and expands it on the next', async () => {
    const { fixture, list, separator } = await mount();
    separator.dispatchEvent(new MouseEvent('dblclick'));
    await fixture.whenStable();
    expect(list.classList.contains('tabs--compact')).toBe(true);
    separator.dispatchEvent(new MouseEvent('dblclick'));
    await fixture.whenStable();
    expect(list.classList.contains('tabs--compact')).toBe(false);
  });

  it('resizes the file list as the separator is dragged, leaving room for the code', async () => {
    const { fixture, list, separator } = await mount();
    drag(separator, 300);
    await fixture.whenStable();
    expect(list.style.width).toBe('300px');
    drag(separator, 2000);
    await fixture.whenStable();
    expect(list.style.width).toBe('640px');
  });

  it('compacts the file list dragged too narrow, and keeps the width it had', async () => {
    const { fixture, list, separator } = await mount();
    drag(separator, 300);
    drag(separator, 0);
    await fixture.whenStable();
    expect(list.classList.contains('tabs--compact')).toBe(true);
    expect(list.style.width).toBe('');
    separator.dispatchEvent(new MouseEvent('dblclick'));
    await fixture.whenStable();
    expect(list.style.width).toBe('300px');
  });

  it('ignores the jitter of a click and the moves of a pointer that is not dragging', async () => {
    const { fixture, list, separator } = await mount();
    drag(separator, 202);
    separator.dispatchEvent(new PointerEvent('pointermove', { clientX: 500 }));
    await fixture.whenStable();
    expect(list.style.width).toBe('');
  });

  it('resizes the file list with the arrows', async () => {
    const { fixture, list, separator } = await mount();
    separator.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();
    expect(list.style.width).toBe('216px');
  });

  it('is a list of tabs the arrows move through, each selecting its file in the panel it names', async () => {
    const { fixture, root } = await mount();
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
    const panel = root.querySelector('[role="tabpanel"]')!;
    await fixture.whenStable();

    expect(tabs.length).toBeGreaterThan(1);
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 0)));
    expect(tabs.map(tab => tab.tabIndex)).toEqual(tabs.map((_, i) => i === 0 ? 0 : -1));
    expect(tabs.every(tab => tab.getAttribute('aria-controls') === panel.id)).toBe(true);
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);

    tabs[0]!.focus();
    tabs[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(root.activeElement).toBe(tabs[1]);
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 1)));
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[1]!.id);
    expect(fixture.element.current().name).toBe(tabs[1]!.title);
  });

  // Safari and Firefox on macOS do not focus a button clicked: the Tab key would come back to the tab focused before
  it('focuses a tab clicked, which the Tab key then reaches', async () => {
    const { fixture, root } = await mount();
    const tabs = [...root.querySelectorAll<HTMLElement>('[role="tab"]')];
    await fixture.whenStable();

    tabs[1]!.click();
    await fixture.whenStable();
    expect(root.activeElement).toBe(tabs[1]);
    expect(tabs.map(tab => tab.getAttribute('tabindex'))).toEqual(tabs.map((_, i) => i === 1 ? '0' : '-1'));
    expect(tabs.map(tab => tab.getAttribute('aria-selected'))).toEqual(tabs.map((_, i) => String(i === 1)));
  });
});
