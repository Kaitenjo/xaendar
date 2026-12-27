import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { CustomElement } = await import('@xaendar/core');
const { _defineServerRender, renderPage } = await import('@xaendar/ssr');

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Waits for what a page left behind, such as an `onInit` going on after an `await`.
 */
const settle = () => new Promise(resolve => setTimeout(resolve));

/**
 * The components whose code went on once the element was defined.
 */
const reached = new Array<string>();

class WaitingAtOnce extends CustomElement {
  public onInit(): void {
    customElements.whenDefined('vendor-dialog').then(() => reached.push('at once'));
  }
}

class WaitingLater extends CustomElement {
  public async onInit(): Promise<void> {
    await Promise.resolve();
    await customElements.whenDefined('vendor-map');
    reached.push('later');
  }
}
customElements.define('waiting-at-once', WaitingAtOnce);
customElements.define('waiting-later', WaitingLater);
_defineServerRender(WaitingAtOnce, out => out.push('<p></p>'));
_defineServerRender(WaitingLater, out => out.push('<p></p>'));

describe('renderPage with a component waiting for an element the server never defines', () => {
  it('forgets the component once the page is over, also when it waits after an await', async () => {
    await renderPage(WaitingAtOnce);
    // The first page waiting after an await has the next ones kept
    await renderPage(WaitingLater);
    await settle();
    await renderPage(WaitingLater);
    await settle();

    customElements.define('vendor-dialog', class extends HTMLElement { });
    customElements.define('vendor-map', class extends HTMLElement { });
    await settle();

    expect(reached).toEqual(['later']);
  });
});
