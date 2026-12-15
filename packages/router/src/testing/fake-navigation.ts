/**
 * A history entry of {@link FakeNavigation}.
 */
type FakeEntry = {
  url: string;
  state: unknown;
};

/**
 * What a navigation of {@link FakeNavigation} is asked for with.
 */
type FakeNavigateInit = {
  navigationType: NavigationType;
  state?: unknown;
  info?: unknown;
  canIntercept?: boolean;
  downloadRequest?: string | null;
  formData?: FormData | null;
};

/**
 * The Navigation API as the specs of the router need it, which happy-dom lacks: entries, `navigate`, `reload`,
 * `traverseTo`, and `navigate` events intercepted, prevented and aborted as the browser does. Used by the specs only.
 */
export class FakeNavigation extends EventTarget {
  /**
   * The history entries.
   */
  public entries: FakeEntry[];
  /**
   * The index of the current entry.
   */
  public index = 0;
  /**
   * Aborts the navigation running, if any.
   */
  private _running: AbortController | undefined;

  /**
   * Creates the navigation of a document showing an URL.
   *
   * @param url - The URL.
   * @param state - The state of its entry.
   */
  constructor(url: string, state?: unknown) {
    super();
    this.entries = [{ url, state }];
  }

  /**
   * The current entry.
   *
   * @returns The entry, as the router reads it.
   */
  public get currentEntry(): NavigationHistoryEntry {
    const { url, state } = this.entries[this.index];
    return { url, getState: () => state } as unknown as NavigationHistoryEntry;
  }

  /**
   * Navigates to an URL.
   *
   * @param url - The URL.
   * @param options - The state, the info and the history behavior.
   * @returns The promises of the navigation.
   */
  public navigate(url: string, options: NavigationNavigateOptions = {}): NavigationResult {
    const replace = options.history === 'replace' || (options.history !== 'push' && url === this.entries[this.index].url);
    return this.dispatch(url, { navigationType: replace ? 'replace' : 'push', state: options.state, info: options.info });
  }

  /**
   * Reloads the current entry.
   *
   * @param options - The info.
   * @returns The promises of the navigation.
   */
  public reload(options: NavigationReloadOptions = {}): NavigationResult {
    const { url, state } = this.entries[this.index];
    return this.dispatch(url, { navigationType: 'reload', state, info: options.info });
  }

  /**
   * Moves to an entry of the history, as back and forward do.
   *
   * @param index - The index of the entry.
   * @returns The promises of the navigation.
   */
  public traverse(index: number): NavigationResult {
    const { url, state } = this.entries[index];
    const result = this.dispatch(url, { navigationType: 'traverse', state });
    this.index = index;
    return result;
  }

  /**
   * Dispatches the `navigate` event of a navigation and runs it as the browser does: prevented, it is aborted;
   * intercepted, its entry is committed at once and it ends with its handlers; neither, it ends at once (a document
   * would be loaded).
   *
   * @param url - The URL.
   * @param init - The type of the navigation and what the event carries.
   * @returns The promises of the navigation.
   */
  public dispatch(url: string, init: FakeNavigateInit): NavigationResult {
    this._running?.abort(new DOMException('Superseded', 'AbortError'));
    const controller = this._running = new AbortController();
    const handlers: (() => Promise<void>)[] = [];
    const event = Object.assign(new Event('navigate', { cancelable: init.navigationType !== 'traverse' }), {
      canIntercept: init.canIntercept ?? true,
      downloadRequest: init.downloadRequest ?? null,
      formData: init.formData ?? null,
      hashChange: false,
      navigationType: init.navigationType,
      info: init.info,
      signal: controller.signal,
      destination: { url, getState: () => init.state },
      intercept: (options: { handler: () => Promise<void> }) => {
        handlers.push(options.handler);
      }
    });
    this.dispatchEvent(event);
    if (event.defaultPrevented) {
      const aborted = Promise.reject(new DOMException('Prevented', 'AbortError'));
      aborted.catch(() => undefined);
      return { committed: aborted, finished: aborted };
    }

    if (init.navigationType === 'push') {
      this.entries.splice(++this.index, Infinity, { url, state: init.state });
    } else if (init.navigationType !== 'traverse') {
      this.entries[this.index] = { url, state: init.state };
    }

    const finished = Promise.all(handlers.map(handler => handler())).then(() => {
      if (controller.signal.aborted) {
        throw controller.signal.reason;
      }
    });
    finished.catch(() => undefined);
    return { committed: Promise.resolve(this.currentEntry), finished: finished as unknown as Promise<NavigationHistoryEntry> };
  }
}
