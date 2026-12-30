// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHost, DialogFollower, type DevtoolsHost } from './dialog-follower.model';

const page = document.documentElement;
const { showModal } = HTMLDialogElement.prototype;
const showPopover = vi.fn();

// happy-dom knows neither the popovers nor the modal dialogs
Object.assign(HTMLElement.prototype, { showPopover, hidePopover: () => undefined });
Object.assign(HTMLDialogElement.prototype, {
  matches(this: HTMLDialogElement, selector: string): boolean {
    return selector === ':modal' && this.open && this.isConnected;
  }
});

let host: DevtoolsHost;
let controller: AbortController;

/**
 * Opens a modal dialog in an element.
 */
function open(parent: ParentNode = document.body): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  parent.append(dialog);
  dialog.showModal();
  return dialog;
}

/**
 * Closes a dialog as a browser does, which says so before.
 */
function close(dialog: HTMLDialogElement): void {
  dialog.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'closed' }));
  dialog.close();
}

beforeEach(() => {
  controller = new AbortController();
  const { addEventListener } = window;
  vi.stubGlobal('addEventListener', (type: string, listener: EventListener, capture: boolean) => addEventListener.call(window, type, listener, { capture, signal: controller.signal }));
  host = createHost();
  new DialogFollower(host).start();
});

afterEach(() => {
  controller.abort();
  vi.unstubAllGlobals();
  HTMLDialogElement.prototype.showModal = showModal;
  document.body.replaceChildren();
  host.remove();
  vi.clearAllMocks();
});

describe('DialogFollower', () => {
  it('follows the last modal dialog open, through the shadow roots, and goes back into the page', () => {
    expect([host.parentNode, host.hasAttribute('popover')]).toEqual([page, false]);
    const first = open();
    expect([host.parentNode, host.getAttribute('popover')]).toEqual([first, 'manual']);
    const second = open(document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }));
    expect(host.parentNode).toBe(second);
    expect(showPopover).toHaveBeenCalledTimes(2);

    close(second);
    expect(host.parentNode).toBe(first);
    first.close();
    expect([host.parentNode, host.hasAttribute('popover')]).toEqual([page, false]);
  });

  it('is out of a dialog before who closes it removes it, and stays in the one open again meanwhile', () => {
    const dialog = open();
    const parents = new Array<ParentNode | null>();
    dialog.addEventListener('beforetoggle', () => parents.push(host.parentNode));
    close(dialog);
    expect(parents).toEqual([page]);

    dialog.showModal();
    dialog.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState: 'open' }));
    dialog.dispatchEvent(new Event('close'));
    expect(host.parentNode).toBe(dialog);
  });

  it('comes back when it is removed with the dialog, or with what it holds, never when it was in the page', async () => {
    const dialog = open();
    while (dialog.firstChild) {
      dialog.firstChild.remove();
    }

    await Promise.resolve();
    expect(host.parentNode).toBe(dialog);
    dialog.remove();
    await Promise.resolve();
    expect(host.parentNode).toBe(page);
    host.remove();
    await Promise.resolve();
    expect(host.isConnected).toBe(false);
  });

  it('moves without leaving the page where the browser can', () => {
    const moveBefore = vi.fn(function (this: Element, node: Node) {
      this.append(node);
    });
    Object.assign(Element.prototype, { moveBefore });
    try {
      const dialog = open();
      expect(moveBefore).toHaveBeenCalledExactlyOnceWith(host, null);
      expect(moveBefore.mock.contexts).toEqual([dialog]);
    } finally {
      delete (Element.prototype as Partial<Element>).moveBefore;
    }
  });

  it('follows a dialog a button opens with a command, once it is open', async () => {
    const dialog = document.body.appendChild(document.createElement('dialog'));
    const button = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }).appendChild(document.createElement('button'));
    const send = (command: string, commandForElement: Element | null = dialog): void => {
      Object.assign(button, { command, commandForElement });
      button.click();
    };
    const wait = () => new Promise<void>(resolve => setTimeout(resolve, 1));
    send('show-modal');
    await wait();
    expect(host.parentNode).toBe(page);

    dialog.open = true;
    document.body.click();
    send('--other');
    send('show-modal', null);
    await wait();
    expect(host.parentNode).toBe(page);
    send('show-modal');
    await wait();
    expect(host.parentNode).toBe(dialog);
  });
});
