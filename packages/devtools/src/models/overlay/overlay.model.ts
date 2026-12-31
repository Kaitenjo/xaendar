import { membersOf } from '@xaendar/internals/dom';
import type { AgentHost } from '../../types/agent-host.type';
import type { AgentMessage } from '../../types/agent-message.type';
import type { Envelope } from '../../types/envelope.type';
import type { PanelMessage } from '../../types/panel-message.type';
import { createHost, DialogFollower } from '../dialog-follower/dialog-follower.model';

/**
 * Where the panel of the page remembers whether it is open and how tall it is.
 */
const STORAGE_KEY = 'xaendar-devtools';

/**
 * The least height of the panel, in pixels.
 */
const MIN_HEIGHT = 120;

/**
 * The styles of the devtools in the page, in a shadow root the styles of the application do not reach.
 */
const STYLES = `
:host { all: initial !important; }
button { position: fixed; right: 12px; bottom: 12px; z-index: 2147483646; width: 36px; height: 36px; padding: 0; border: 1px solid #ffffff40; border-radius: 50%; background: #1f2330; color: #8ea2ff; font: 700 13px/1 system-ui, sans-serif; cursor: pointer; opacity: .6; }
button:hover, button:focus-visible { opacity: 1; }
section { position: fixed; inset: auto 0 0; z-index: 2147483646; background: #1f2330; box-shadow: 0 -2px 16px #0005; }
iframe { display: block; width: 100%; height: 100%; border: 0; color-scheme: normal; }
.handle { position: absolute; inset: -4px 0 auto; height: 8px; cursor: ns-resize; touch-action: none; }
.dragging iframe { pointer-events: none; }
.box { position: fixed; z-index: 2147483645; box-sizing: border-box; border: 1px solid #5b7cff; background: #5b7cff33; pointer-events: none; }
.box span { position: absolute; top: 100%; left: 0; padding: 2px 6px; background: #1f2330; color: #fff; font: 12px/1.4 ui-monospace, monospace; white-space: nowrap; }
.box.low span { top: auto; bottom: 100%; }
[hidden] { display: none; }
`;

/**
 * What the overlay tells the agent.
 */
export type OverlayListener = {
  /**
   * Answers a message of a panel.
   *
   * @param message - The message.
   */
  receive(message: PanelMessage): void;
  /**
   * Selects the element the user chose.
   *
   * @param element - The element.
   */
  select(element: Element): void;
};

/**
 * The devtools in the page: a button opening the panel, in a frame of its own, the box showing where an element is, and
 * the messages between the panels and the agent.
 *
 * A message is accepted from the frame of the panel, or from the window itself, where the content script of the browser
 * extension writes the ones of its panel: never from another window, such as a page holding this one in a frame.
 */
export class Overlay implements AgentHost {
  public readonly element = createHost();
  /**
   * Keeps the devtools usable while the application shows a modal dialog.
   */
  private readonly _follower = new DialogFollower(this.element);
  /**
   * The button.
   */
  private readonly _button = document.createElement('button');
  /**
   * The panel: the handle resizing it, and its frame while it is open.
   */
  private readonly _panel = document.createElement('section');
  /**
   * The box over the element shown.
   */
  private readonly _box = document.createElement('div');
  /**
   * The frame of the panel, `undefined` while it is closed.
   */
  private _frame: HTMLIFrameElement | undefined;
  /**
   * The window of the panel of the page, `undefined` until it connects: another one once the frame is loaded again.
   */
  private _framed: Window | undefined;
  /**
   * The windows whose panel is connected.
   */
  private readonly _connected = new Set<Window>();
  /**
   * Ends the choice of an element, `undefined` when the user is not choosing.
   */
  private _picking: AbortController | undefined;

  /**
   * @param _url - The page of the panel.
   * @param _listener - The agent.
   */
  constructor(private readonly _url: string, private readonly _listener: OverlayListener) {
    const handle = document.createElement('div');
    handle.className = 'handle';
    handle.addEventListener('pointerdown', event => this._resize(event, handle));
    this._button.textContent = 'Xd';
    this._button.title = 'Xaendar devtools (Alt+Shift+X)';
    this._button.setAttribute('aria-label', 'Open the Xaendar devtools');
    this._button.addEventListener('click', () => this.toggle());
    this._panel.append(handle);
    this._panel.hidden = true;
    this._box.className = 'box';
    this._box.append(document.createElement('span'));
    this._box.hidden = true;
    // Not a <style>, which a Content Security Policy without 'unsafe-inline' refuses
    const styles = new CSSStyleSheet();
    styles.replaceSync(STYLES);
    const root = this.element.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [styles];
    root.append(this._button, this._panel, this._box);
  }

  /**
   * Adds the devtools to the page, their panel open when it was before.
   */
  public start(): void {
    this._follower.start();
    addEventListener('message', event => this._onMessage(event));
    addEventListener('keydown', event => {
      if (event.altKey && event.shiftKey && event.code === 'KeyX') {
        event.preventDefault();
        this.toggle();
      }
    });
    if (readState().open) {
      this.toggle();
    }

    // A panel of the extension open since before the page was loaded connects again
    postMessage({ source: 'xaendar-agent', message: { type: 'ready' } } satisfies Envelope, location.origin);
  }

  /**
   * Opens the panel, or closes it.
   */
  public toggle(): void {
    if (this._frame) {
      if (this._framed) {
        this._leave(this._framed);
      }

      this._framed = undefined;
      this._frame.remove();
      this._frame = undefined;
    } else {
      this._frame = document.createElement('iframe');
      this._frame.title = 'Xaendar devtools';
      this._frame.src = this._url;
      this._panel.append(this._frame);
      this._setHeight(readState().height ?? innerHeight * .4);
    }

    this._follower.place();
    this._panel.hidden = !this._frame;
    this._button.hidden = !!this._frame;
    writeState({ open: !!this._frame });
  }

  public post(message: AgentMessage): void {
    for (const panel of this._connected) {
      panel.postMessage({ source: 'xaendar-agent', message } satisfies Envelope, location.origin);
    }
  }

  public highlight(element: Element | undefined): void {
    const rect = element && rectOf(element);
    this._box.hidden = !rect;
    if (rect) {
      const { left, top, width, height } = rect;
      Object.assign(this._box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
      this._box.classList.toggle('low', top + height + 24 > innerHeight);
      this._box.firstElementChild!.textContent = `<${membersOf(element).localName}> ${Math.round(width)} × ${Math.round(height)}`;
    }
  }

  public pick(active: boolean): void {
    this._picking?.abort();
    this._picking = undefined;
    this.highlight(undefined);
    if (!active) {
      return;
    }

    const { signal } = this._picking = new AbortController();
    // The devtools themselves are not chosen
    const chosen = (event: Event): Element | undefined => event.composedPath().includes(this.element) ? undefined : event.composedPath().find(target => target instanceof Element);
    const stop = (event: Event): void => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const options = { capture: true, signal };
    addEventListener('pointermove', event => this.highlight(chosen(event)), options);
    // The application does not see the press either: a button acting on it would run
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'] as const) {
      addEventListener(type, event => {
        const element = chosen(event);
        if (!element) {
          return;
        }

        stop(event);
        // A disabled control receives no click: the release of the main button chooses it, and only it, as the release of
        // a scrollbar is told on the element scrolled
        const released = type === 'pointerup' && !(event as PointerEvent).button && event.composedPath().some(target => target instanceof Element && membersOf(target).matches(':disabled'));
        if (released || type === 'click') {
          this._endPick();
          this._listener.select(element);
        }

        if (released) {
          stopNextClick(stop);
        }
      }, options);
    }

    addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        stop(event);
        this._endPick();
      }
    }, options);
  }

  /**
   * Ends the choice of an element from the page, telling the panels.
   */
  private _endPick(): void {
    this.pick(false);
    this.post({ type: 'picking', active: false });
  }

  /**
   * Passes a message of a panel to the agent.
   *
   * @param event - The message, or one of the application.
   */
  private _onMessage({ data, source }: MessageEvent): void {
    const envelope = data as Partial<Envelope> | null;
    if (envelope?.source !== 'xaendar-panel' || !source || (source !== window && source !== this._frame?.contentWindow)) {
      return;
    }

    const message = envelope.message as PanelMessage;
    if (message.type === 'close') {
      // The panel of the extension is closed by the browser
      if (source !== window) {
        this.toggle();
      }
    } else if (message.type === 'disconnect') {
      this._leave(source as Window);
    } else {
      if (message.type === 'connect') {
        this._connected.add(source as Window);
        if (source !== window) {
          this._reconnect(source as Window);
        }
      }

      this._listener.receive(message);
    }
  }

  /**
   * Remembers the window of the panel of the page, forgetting the one it had before the frame was loaded again: the agent
   * is not told, so that the element selected and the recording stay.
   *
   * @param panel - The window.
   */
  private _reconnect(panel: Window): void {
    if (this._framed && this._framed !== panel) {
      this._connected.delete(this._framed);
    }

    this._framed = panel;
  }

  /**
   * Forgets a panel, telling the agent once the last one left.
   *
   * @param panel - Its window.
   */
  private _leave(panel: Window): void {
    if (this._connected.delete(panel) && !this._connected.size) {
      this._listener.receive({ type: 'disconnect' });
    }
  }

  /**
   * Resizes the panel while its handle is dragged.
   *
   * @param event - The press of the handle.
   * @param handle - The handle.
   */
  private _resize(event: PointerEvent, handle: HTMLElement): void {
    const dragging = new AbortController();
    handle.setPointerCapture(event.pointerId);
    // The frame would take the pointer
    this._panel.classList.add('dragging');
    handle.addEventListener('pointermove', ({ clientY }) => this._setHeight(innerHeight - clientY), { signal: dragging.signal });
    handle.addEventListener('lostpointercapture', () => {
      dragging.abort();
      this._panel.classList.remove('dragging');
      writeState({ height: this._panel.offsetHeight });
    }, { signal: dragging.signal });
  }

  /**
   * Sets the height of the panel, within the window.
   *
   * @param height - The height, in pixels.
   */
  private _setHeight(height: number): void {
    this._panel.style.height = `${Math.max(MIN_HEIGHT, Math.min(height, innerHeight - 40))}px`;
  }
}

/**
 * Stops the click that follows the release of the pointer on what is disabled, if any comes: a link in a disabled
 * fieldset receives one, a button does not. Up to the next press, without the clicks of the keyboard and of `click()`,
 * which count no press.
 *
 * @param stop - Stops an event.
 */
function stopNextClick(stop: (event: Event) => void): void {
  const waiting = new AbortController();
  const options = { capture: true, signal: waiting.signal };
  addEventListener('click', event => {
    if (event.detail) {
      waiting.abort();
      stop(event);
    }
  }, options);
  addEventListener('pointerdown', () => waiting.abort(), options);
}

/**
 * Finds where a node is in the window. An element generating no box (`display: contents`) is where the content rendered
 * in its place is: its shadow root, the nodes assigned to a slot, else its children.
 *
 * @param node - The node.
 * @returns Its rectangle, `undefined` when nothing of it is rendered: the browser gives one in the corner of the window.
 */
function rectOf(node: Node): DOMRect | undefined {
  if (node instanceof Element && getComputedStyle(node).display === 'contents') {
    let around: DOMRect | undefined;
    for (const child of node instanceof HTMLSlotElement ? node.assignedNodes({ flatten: true }) : (membersOf(node).shadowRoot ?? membersOf(node)).childNodes) {
      const rect = rectOf(child);
      around = around && rect ? unite(around, rect) : around ?? rect;
    }

    return around;
  }

  let boxed: Element | Range;
  if (node instanceof Element) {
    boxed = membersOf(node);
  } else {
    boxed = document.createRange();
    boxed.selectNodeContents(node);
  }

  return boxed.getClientRects().length ? boxed.getBoundingClientRect() : undefined;
}

/**
 * Gives the smallest rectangle holding two.
 *
 * @param first - The first one.
 * @param second - The second one.
 * @returns The rectangle.
 */
function unite(first: DOMRect, second: DOMRect): DOMRect {
  const left = Math.min(first.left, second.left);
  const top = Math.min(first.top, second.top);
  return new DOMRect(left, top, Math.max(first.right, second.right) - left, Math.max(first.bottom, second.bottom) - top);
}

/**
 * What the panel of the page remembers.
 */
type PanelState = {
  /**
   * Whether it is open.
   */
  readonly open?: boolean;
  /**
   * How tall it is, in pixels.
   */
  readonly height?: number;
};

/**
 * Reads what the panel remembers.
 *
 * @returns The state, empty where the storage is not available.
 */
function readState(): PanelState {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as PanelState;
  } catch {
    return {};
  }
}

/**
 * Remembers something of the panel.
 *
 * @param state - What changed.
 */
function writeState(state: PanelState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readState(), ...state }));
  } catch {
    // Without a storage the panel opens closed the next time
  }
}
