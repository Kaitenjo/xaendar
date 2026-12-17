/**
 * A history entry of {@link FakeNavigation}.
 */
export type FakeHistoryEntry = {
  url: string;
  state: unknown;
  key: string;
};

/**
 * What a navigation of {@link FakeNavigation} is asked for with, by `dispatch`.
 */
export type FakeNavigateInit = {
  navigationType: NavigationType;
  state?: unknown;
  info?: unknown;
  canIntercept?: boolean;
  downloadRequest?: string | null;
  formData?: FormData | null;
  /**
   * Whether the event can be prevented: by default every type but `traverse`, as a back button pressed without a user
   * activation.
   */
  cancelable?: boolean;
  /**
   * The index of the entry a `traverse` goes to.
   */
  index?: number;
};

/**
 * The options of an interception, kept by {@link FakeNavigation} as `intercepted`.
 */
export type FakeInterceptOptions = {
  handler?: () => Promise<void>;
  focusReset?: string;
  scroll?: string;
};

/**
 * The Navigation API the router needs, for the tests of an application running in a DOM that lacks it (happy-dom,
 * jsdom): entries with their keys, `navigate`, `reload`, `traverseTo`, and `navigate` events intercepted, prevented and
 * aborted as the browser does. As Chromium, it refuses every key to `traverseTo` (`InvalidStateError`) until the task
 * after the one preventing a `traverse`.
 *
 * It changes neither `location` nor the address of the document, and turns no click on a link into a navigation: a
 * test navigates with `router.navigate()`, or with `dispatch` as a link or a back button would.
 */
export class FakeNavigation extends EventTarget {
  /**
   * The history entries.
   */
  public entries: FakeHistoryEntry[];
  /**
   * The index of the current entry.
   */
  public index = 0;
  /**
   * The options of the last interception.
   */
  public intercepted: FakeInterceptOptions | undefined;
  /**
   * The URLs of the navigations whose `event.scroll()` was called, in order.
   */
  public scrolls: string[] = [];
  /**
   * The count of the keys given.
   */
  private _keys = 0;
  /**
   * Aborts the navigation running, if any.
   */
  private _running: AbortController | undefined;
  /**
   * Whether a `traverse` was prevented in the current task, during which Chromium refuses every key to `traverseTo`.
   */
  private _closing = false;

  /**
   * Creates the navigation of a document showing an URL.
   *
   * @param url - The URL.
   * @param state - The state of its entry.
   */
  constructor(url: string, state?: unknown) {
    super();
    this.entries = [{ url, state, key: this._key() }];
  }

  /**
   * The current entry.
   *
   * @returns The entry, as the router reads it.
   */
  public get currentEntry(): NavigationHistoryEntry {
    const { url, state, key } = this.entries[this.index];
    return { url, key, index: this.index, getState: () => state } as unknown as NavigationHistoryEntry;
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
   * @param options - The info and the new state.
   * @returns The promises of the navigation.
   */
  public reload(options: NavigationReloadOptions = {}): NavigationResult {
    const { url, state } = this.entries[this.index];
    return this.dispatch(url, { navigationType: 'reload', state: 'state' in options ? options.state : state, info: options.info });
  }

  /**
   * Moves to an entry of the history, as the back and forward buttons do.
   *
   * @param index - The index of the entry.
   * @param cancelable - Whether the move can be prevented, as with a user activation.
   * @returns The promises of the navigation.
   */
  public traverse(index: number, cancelable = false): NavigationResult {
    const { url, state } = this.entries[index];
    return this.dispatch(url, { navigationType: 'traverse', state, index, cancelable });
  }

  /**
   * Moves to an entry of the history by its key, as a script does: the move can be prevented.
   *
   * @param key - The key of the entry.
   * @param options - The info.
   * @returns The promises of the navigation, rejected with an `InvalidStateError` for a key no entry has, and for any
   *   key in the task that prevented a `traverse`.
   */
  public traverseTo(key: string, options: NavigationOptions = {}): NavigationResult {
    const index = this._closing ? -1 : this.entries.findIndex(entry => entry.key === key);
    if (index === -1) {
      const invalid = Promise.reject(new DOMException('No entry has the key', 'InvalidStateError'));
      invalid.catch(() => undefined);
      return { committed: invalid, finished: invalid };
    }

    const { url, state } = this.entries[index];
    return this.dispatch(url, { navigationType: 'traverse', state, index, info: options.info, cancelable: true });
  }

  /**
   * Dispatches the `navigate` event of a navigation and runs it as the browser does: prevented, it is aborted and the
   * history stays as it is; intercepted, its entry is committed at once and it ends with its handlers; neither, it ends
   * at once (a document would be loaded).
   *
   * @param url - The URL.
   * @param init - The type of the navigation and what the event carries.
   * @returns The promises of the navigation.
   */
  public dispatch(url: string, init: FakeNavigateInit): NavigationResult {
    this._running?.abort(new DOMException('Superseded', 'AbortError'));
    const controller = this._running = new AbortController();
    const handlers: (() => Promise<void>)[] = [];
    let over = false;
    const traverse = init.navigationType === 'traverse';
    const destinationKey = traverse ? this.entries[init.index!].key : '';
    const event = Object.assign(new Event('navigate', { cancelable: init.cancelable ?? !traverse }), {
      canIntercept: init.canIntercept ?? true,
      downloadRequest: init.downloadRequest ?? null,
      formData: init.formData ?? null,
      hashChange: false,
      navigationType: init.navigationType,
      info: init.info,
      signal: controller.signal,
      destination: { url, key: destinationKey, index: traverse ? init.index! : this.index + Number(init.navigationType === 'push'), getState: () => init.state },
      scroll: () => {
        // as the browser: once its handlers settle, a navigation scrolls no more
        if (over) {
          throw new DOMException('Finished', 'InvalidStateError');
        }

        this.scrolls.push(url);
      },
      intercept: (options: FakeInterceptOptions = {}) => {
        this.intercepted = options;
        if (options.handler) {
          handlers.push(options.handler);
        }
      }
    });
    this.dispatchEvent(event);
    if (event.defaultPrevented) {
      if (traverse) {
        this._closing = true;
        setTimeout(() => {
          this._closing = false;
        });
      }

      const aborted = Promise.reject(new DOMException('Prevented', 'AbortError'));
      aborted.catch(() => undefined);
      return { committed: aborted, finished: aborted };
    }

    if (init.navigationType === 'push') {
      this.entries.splice(++this.index, Infinity, { url, state: init.state, key: this._key() });
    } else if (traverse) {
      this.index = init.index!;
    } else {
      this.entries[this.index] = { url, state: init.state, key: this.entries[this.index].key };
    }

    const finished = Promise.all(handlers.map(handler => handler())).then(() => {
      over = true;
      if (controller.signal.aborted) {
        throw controller.signal.reason;
      }
    });
    finished.catch(() => undefined);
    return { committed: Promise.resolve(this.currentEntry), finished: finished as unknown as Promise<NavigationHistoryEntry> };
  }

  /**
   * Gives the key of a new entry.
   *
   * @returns The key.
   */
  private _key(): string {
    return `key-${this._keys++}`;
  }
}
