// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelMessage } from '../../types/panel-message.type';
import { Overlay } from './overlay.model';

const listener = { receive: vi.fn(), select: vi.fn() };
const { showModal } = HTMLDialogElement.prototype;
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

let overlay: Overlay;
let button: HTMLButtonElement;
let panel: HTMLElement;
let box: HTMLElement;
let controller: AbortController;

/**
 * Sends the overlay a message as a window does.
 */
const send = (source: Window | null, data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, source } as MessageEventInit));
const tell = (source: Window | null, message: PanelMessage) => send(source, { source: 'xaendar-panel', message });

/**
 * The window of the frame of the panel.
 */
const frameWindow = (): Window => panel.querySelector('iframe')!.contentWindow!;

// happy-dom loads no page in a frame, which has no window then: each frame is given one of its own
const windows = new WeakMap<object, Window>();
vi.spyOn(console, 'error').mockReturnValue();
Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', { get(this: object) {
  const held = windows.get(this) ?? { postMessage: () => undefined } as unknown as Window;
  windows.set(this, held);
  return held;
} });

/**
 * Creates the overlay, removing its listeners of the window after the test.
 */
function create(): Overlay {
  const created = new Overlay('about:blank', listener);
  button = created.element.shadowRoot!.querySelector('button')!;
  panel = created.element.shadowRoot!.querySelector('section')!;
  box = created.element.shadowRoot!.querySelector('.box')!;
  return created;
}

beforeEach(() => {
  controller = new AbortController();
  const { addEventListener } = window;
  vi.stubGlobal('addEventListener', (type: string, listener: EventListener, options: AddEventListenerOptions = {}) => {
    addEventListener.call(window, type, listener, { ...options, signal: options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal });
  });
  overlay = create();
  overlay.start();
});

afterEach(() => {
  controller.abort();
  HTMLDialogElement.prototype.showModal = showModal;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  overlay.element.remove();
  document.body.replaceChildren();
  localStorage.clear();
});

describe('Overlay', () => {
  it('adds a button to the page, which opens the panel in its frame, remembering it', () => {
    expect(document.documentElement.lastElementChild).toBe(overlay.element);
    expect([button.hidden, panel.hidden]).toEqual([false, true]);

    button.click();
    expect([button.hidden, panel.hidden, panel.querySelector('iframe')!.getAttribute('src')]).toEqual([true, false, 'about:blank']);
    expect(JSON.parse(localStorage.getItem('xaendar-devtools')!)).toEqual({ open: true });

    overlay.element.remove();
    controller.abort();
    controller = new AbortController();
    overlay = create();
    overlay.start();
    expect(panel.hidden).toBe(false);
  });

  it('is styled without a <style>, which the Content Security Policy of a page may refuse', () => {
    const { adoptedStyleSheets } = overlay.element.shadowRoot!;
    expect(adoptedStyleSheets.flatMap(({ cssRules }) => Array.from(cssRules, ({ cssText }) => cssText)).join()).toContain('.handle');
    expect(overlay.element.shadowRoot!.querySelector('style, [style]')).toBeNull();
  });

  it('opens and closes the panel with the shortcut', () => {
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(press({ code: 'KeyX' })).toBe(false);
    expect(panel.hidden).toBe(true);
    expect(press({ code: 'KeyX', altKey: true, shiftKey: true })).toBe(true);
    expect(panel.hidden).toBe(false);
    press({ code: 'KeyX', altKey: true, shiftKey: true });
    expect([panel.hidden, panel.querySelector('iframe')]).toEqual([true, null]);
  });

  it('works without a storage', () => {
    vi.stubGlobal('localStorage', undefined);
    button.click();
    expect(panel.hidden).toBe(false);
  });

  it('tells the page it started, for the panel of the extension', async () => {
    const post = vi.spyOn(window, 'postMessage').mockReturnValue();
    vi.stubGlobal('postMessage', post);
    create().start();
    expect(post).toHaveBeenCalledWith({ source: 'xaendar-agent', message: { type: 'ready' } }, location.origin);
    await flush();
  });

  it('passes the messages of its own frame and of the window on, never the ones of another window nor of the application', () => {
    button.click();
    tell(frameWindow(), { type: 'connect' });
    tell(window, { type: 'select', id: 1 });
    expect(listener.receive.mock.calls).toEqual([[{ type: 'connect' }], [{ type: 'select', id: 1 }]]);

    listener.receive.mockClear();
    tell({} as Window, { type: 'connect' });
    tell(null, { type: 'connect' });
    send(window, null);
    send(window, 'text');
    send(window, { source: 'xaendar-agent', message: { type: 'connect' } });
    expect(listener.receive).not.toHaveBeenCalled();
  });

  it('answers the panels connected, and tells the agent once the last one left', () => {
    button.click();
    const inFrame = vi.spyOn(frameWindow(), 'postMessage').mockReturnValue();
    const inWindow = vi.spyOn(window, 'postMessage').mockReturnValue();
    overlay.post({ type: 'ready' });
    expect(inFrame).not.toHaveBeenCalled();

    tell(frameWindow(), { type: 'connect' });
    tell(window, { type: 'connect' });
    overlay.post({ type: 'ready' });
    expect(inFrame).toHaveBeenCalledExactlyOnceWith({ source: 'xaendar-agent', message: { type: 'ready' } }, location.origin);
    expect(inWindow).toHaveBeenCalledOnce();

    listener.receive.mockClear();
    tell(window, { type: 'disconnect' });
    tell(window, { type: 'disconnect' });
    expect(listener.receive).not.toHaveBeenCalled();
    tell(window, { type: 'close' });
    expect(panel.hidden).toBe(false);
    tell(frameWindow(), { type: 'close' });
    expect(panel.hidden).toBe(true);
    expect(listener.receive).toHaveBeenCalledExactlyOnceWith({ type: 'disconnect' });
  });

  it('keeps the agent connected when the frame of the panel is loaded again, in a window of its own', () => {
    button.click();
    button.click();
    button.click();
    const first = frameWindow();
    tell(first, { type: 'connect' });
    windows.delete(panel.querySelector('iframe')!);
    const second = frameWindow();
    const inFirst = vi.spyOn(first, 'postMessage').mockReturnValue();
    const inSecond = vi.spyOn(second, 'postMessage').mockReturnValue();
    tell(second, { type: 'connect' });
    overlay.post({ type: 'ready' });
    expect([inFirst.mock.calls.length, inSecond.mock.calls.length]).toEqual([0, 1]);
    expect(listener.receive.mock.calls).toEqual([[{ type: 'connect' }], [{ type: 'connect' }]]);

    button.click();
    expect(listener.receive).toHaveBeenLastCalledWith({ type: 'disconnect' });
  });

  it('shows where an element is, its name above it at the bottom of the window', () => {
    const element = document.body.appendChild(document.createElement('p'));
    const rect = vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ left: 1, top: 2, width: 30.4, height: 40 } as DOMRect);
    overlay.highlight(element);
    expect([box.hidden, box.style.left, box.style.top, box.style.width, box.style.height, box.textContent, box.classList.contains('low')]).toEqual([false, '1px', '2px', '30.4px', '40px', '<p> 30 × 40', false]);

    rect.mockReturnValue({ left: 1, top: innerHeight - 10, width: 30, height: 10 } as DOMRect);
    overlay.highlight(element);
    expect(box.classList.contains('low')).toBe(true);
    overlay.highlight(undefined);
    expect(box.hidden).toBe(true);
  });

  it('shows an element generating no box around its content, and nothing when it has none', () => {
    // happy-dom lays nothing out: the texts and the elements are given their rectangles
    const rects = new Map<Node, DOMRect>();
    const place = <Placed extends Node>(node: Placed, ...rect: [number, number, number, number]) => {
      rects.set(node, new DOMRect(...rect));
      return node;
    };
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: Element) { return (rects.has(this) ? [rects.get(this)] : []) as unknown as DOMRectList; });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return rects.get(this) ?? new DOMRect(); });
    vi.spyOn(Range.prototype, 'getClientRects').mockImplementation(function (this: Range) { return (rects.has(this.startContainer) ? [rects.get(this.startContainer)] : []) as unknown as DOMRectList; });
    vi.spyOn(Range.prototype, 'getBoundingClientRect').mockImplementation(function (this: Range) { return rects.get(this.startContainer)!; });
    const drawn = () => [box.hidden, box.style.left, box.style.top, box.style.width, box.style.height];

    const host = document.body.appendChild(document.createElement('div'));
    host.style.display = 'contents';
    overlay.highlight(host);
    expect(box.hidden).toBe(true);

    const slot = document.createElement('slot');
    slot.style.display = 'contents';
    host.append(place(document.createTextNode('text'), 40, 10, 20, 10), document.createElement('p'));
    host.attachShadow({ mode: 'open' }).append(document.createComment('start'), place(document.createElement('p'), 10, 20, 30, 40), slot, place(document.createElement('p'), 15, 25, 5, 5));
    overlay.highlight(host);
    expect(drawn()).toEqual([false, '10px', '10px', '50px', '50px']);

    overlay.highlight(host.querySelector('p')!);
    expect(box.hidden).toBe(true);

    // The fields of a form may have the names of the members read
    const form = document.body.appendChild(document.createElement('form'));
    form.append(place(document.createElement('p'), 1, 2, 3, 4));
    const field = document.createElement('input');
    for (const name of ['localName', 'shadowRoot', 'childNodes', 'getClientRects', 'getBoundingClientRect']) {
      Object.defineProperty(form, name, { configurable: true, value: field });
    }

    overlay.highlight(place(form, 5, 6, 7, 8));
    expect([...drawn(), box.textContent]).toEqual([false, '5px', '6px', '7px', '8px', '<form> 7 × 8']);
    form.style.display = 'contents';
    overlay.highlight(form);
    expect(drawn()).toEqual([false, '1px', '2px', '3px', '4px']);
  });

  describe('choosing an element', () => {
    const fire = (target: Element, type: string, init: MouseEventInit = {}) => target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, ...init }));
    const seen = vi.fn();
    let element: HTMLElement;
    let disabled: HTMLElement;

    beforeEach(() => {
      element = document.body.appendChild(document.createElement('p'));
      const fieldset = document.body.appendChild(document.createElement('fieldset'));
      fieldset.disabled = true;
      disabled = fieldset.appendChild(document.createElement('a'));
      for (const type of ['pointerdown', 'pointerup', 'click']) {
        element.addEventListener(type, () => seen(type));
        disabled.addEventListener(type, () => seen(type));
      }

      overlay.pick(true);
    });

    it('chooses the element clicked, the application seeing nothing of the press', () => {
      fire(element, 'pointermove');
      expect(box.textContent).toContain('<p>');
      fire(element, 'pointerdown');
      // A scrollbar released ends here, with no click
      fire(element, 'pointerup');
      expect(listener.select).not.toHaveBeenCalled();
      fire(element, 'click', { detail: 1 });
      expect(listener.select).toHaveBeenCalledExactlyOnceWith(element);
      expect([box.hidden, seen.mock.calls]).toEqual([true, []]);

      fire(element, 'click', { detail: 1 });
      expect(seen).toHaveBeenCalledOnce();
      expect(listener.select).toHaveBeenCalledOnce();
    });

    it('chooses what is disabled once the main button is released on it, as it may receive no click', () => {
      fire(disabled, 'pointerdown');
      fire(disabled, 'pointerup', { button: 2 });
      expect(listener.select).not.toHaveBeenCalled();
      fire(disabled, 'pointerup');
      expect(listener.select).toHaveBeenCalledExactlyOnceWith(disabled);
      expect(seen).not.toHaveBeenCalled();

      fire(element, 'pointerdown');
      fire(element, 'click', { detail: 1 });
      expect(seen.mock.calls).toEqual([['pointerdown'], ['click']]);
    });

    it('hides from the application the click following that release, and no other', () => {
      fire(disabled, 'pointerup');
      disabled.click();
      expect(seen).toHaveBeenCalledOnce();
      fire(disabled, 'click', { detail: 1 });
      expect(seen).toHaveBeenCalledOnce();
      fire(disabled, 'click', { detail: 1 });
      expect(seen).toHaveBeenCalledTimes(2);
    });

    it('does not choose the devtools', () => {
      fire(button, 'pointermove');
      expect(box.hidden).toBe(true);
      fire(button, 'pointerdown');
      overlay.element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(listener.select).not.toHaveBeenCalled();
    });
  });

  it('stops the choice with Escape, telling the panels', () => {
    const inWindow = vi.spyOn(window, 'postMessage').mockReturnValue();
    tell(window, { type: 'connect' });
    overlay.pick(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(inWindow).not.toHaveBeenCalled();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(inWindow).toHaveBeenCalledExactlyOnceWith({ source: 'xaendar-agent', message: { type: 'picking', active: false } }, location.origin);
  });

  it('resizes the panel by its handle, within the window, remembering the height', () => {
    button.click();
    const handle = panel.querySelector<HTMLElement>('.handle')!;
    handle.setPointerCapture = vi.fn();
    const fire = (type: string, clientY = 0) => handle.dispatchEvent(new PointerEvent(type, { clientY, pointerId: 1 }));
    fire('pointerdown');
    expect(panel.classList.contains('dragging')).toBe(true);
    fire('pointermove', innerHeight - 300);
    expect(panel.style.height).toBe('300px');
    fire('pointermove', innerHeight);
    expect(panel.style.height).toBe('120px');
    fire('pointermove', -100);
    expect(panel.style.height).toBe(`${innerHeight - 40}px`);

    vi.spyOn(panel, 'offsetHeight', 'get').mockReturnValue(300);
    fire('lostpointercapture');
    fire('pointermove', innerHeight - 200);
    expect([panel.classList.contains('dragging'), panel.style.height]).toEqual([false, `${innerHeight - 40}px`]);
    expect(JSON.parse(localStorage.getItem('xaendar-devtools')!)).toEqual({ open: true, height: 300 });
    button.click();
    button.click();
    expect(panel.style.height).toBe('300px');
  });
});
