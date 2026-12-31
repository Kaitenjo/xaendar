import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `connected-callback.ts`, shown by the page components/lifecycle and the API reference of core.
 */
export const CONNECTED_CALLBACK: SourceFile = {
  name: 'connected-callback.ts',
  lang: 'ts',
  code: `/**
 * A component trying to run code at every connection by overriding the callback of the browser.
 */
export class TimerComponent extends CustomElement {
  /**
   * Overrides the connection callback, which CustomElement keeps private: use onInit instead.
   */
  public connectedCallback(): void {
    // ✗ Class 'TimerComponent' incorrectly extends base class 'CustomElement'.
    //   Property 'connectedCallback' is private in type 'CustomElement' but not in type 'TimerComponent'.
  }
}`
};

/**
 * The snippet `lifecycle-hooks.ts`, shown by the page components/lifecycle and the API reference of core.
 */
export const LIFECYCLE_HOOKS: SourceFile = {
  name: 'lifecycle-hooks.ts',
  lang: 'ts',
  code: `/**
 * A clock writing the time in the title of the page.
 */
export class ClockComponent extends CustomElement {
  /**
   * The current time.
   */
  public readonly now = signal(new Date());
  /**
   * The interval updating the time.
   */
  private _timer: ReturnType<typeof setInterval> | undefined;

  /**
   * Runs once per element: the shadow root exists, the template is not rendered.
   */
  public constructor() {
    super();
  }

  /**
   * Runs at every render, before it: at the first connection, and after the framework destroyed the element.
   */
  public onInit(): void {
    this._timer = setInterval(() => this.now.set(new Date()), 1000);
    this.effect(() => document.title = this.now().toLocaleTimeString());
  }

  /**
   * Runs at every render, after it: the elements of the template and the view queries are there.
   */
  public afterRender(): void {}

  /**
   * Runs when code removes the element with the DOM APIs, which suspends it: its effects stop watching the
   * signals with no code of yours, the interval is yours to stop.
   */
  public onDisconnect(): void {
    clearInterval(this._timer);
  }

  /**
   * Runs when the element is inserted again after its suspension: nothing renders again.
   */
  public onConnect(): void {
    this._timer = setInterval(() => this.now.set(new Date()), 1000);
  }

  /**
   * Runs when the framework removes the element, before the template is removed. The effects created with
   * this.effect() are disposed right after, with no code of yours.
   */
  public onDestroy(): void {
    clearInterval(this._timer);
  }
}`
};
