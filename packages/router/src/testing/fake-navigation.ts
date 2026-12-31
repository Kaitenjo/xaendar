/**
 * A history entry of {@link FakeNavigation}.
 */
export type FakeHistoryEntry = {
  url: string;
  state: unknown;
  key: string;
  /**
   * The id of the entry, its key when not given: a `push` and a `replace` give a new one, a `traverse` and a `reload`
   * keep it, as the browser does.
   */
  id?: string;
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
  /**
   * Whether the document stays: by default for a `traverse` and for a fragment of the current URL. `true` with the
   * current URL is a `history.pushState` or a `history.replaceState` keeping it.
   */
  sameDocument?: boolean;
  /**
   * The link followed, `null` by default: a navigation of a script.
   */
  sourceElement?: Element | null;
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
 * jsdom): entries with their keys and ids, `navigate`, `reload`, `traverseTo`, and `navigate` events intercepted, prevented and
 * aborted as the browser does. As Chromium, it refuses every key to `traverseTo` (`InvalidStateError`) until the task
 * after the one preventing a `traverse`.
 *
 * It changes neither `location` nor the address of the document, and turns no click on a link into a navigation: a
 * test navigates with `router.navigate()`, or with `dispatch` as a link or a back button would.
 */
export class FakeNavigation extends EventTarget {
  /**
   * The history entries, as the fake keeps them: `entries()` gives them as the Navigation API does.
   */
  public history: FakeHistoryEntry[];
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
   * The navigation intercepted in progress, `null` for none. Once it ends, `navigatesuccess` is dispatched.
   */
  public transition: Pick<NavigationTransition, 'navigationType' | 'from'> | null = null;
  /**
   * The count of the keys given.
   */
  private _keys = 0;
  /**
   * The count of the ids given to the entries a `replace` makes.
   */
  private _ids = 0;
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
    this.history = [{ url, state, key: this._key() }];
  }

  /**
   * The current entry.
   *
   * @returns The entry, as the router reads it.
   */
  public get currentEntry(): NavigationHistoryEntry {
    const { url, state, key, id } = this.history[this.index];
    return { url, key, id: id ?? key, index: this.index, getState: () => state } as unknown as NavigationHistoryEntry;
  }

  /**
   * The entries of the history, as the Navigation API gives them.
   *
   * @returns The entries, each with its URL, key, id, index and state.
   */
  public entries(): NavigationHistoryEntry[] {
    return this.history.map(({ url, state, key, id }, index) => ({ url, key, id: id ?? key, index, getState: () => state }) as unknown as NavigationHistoryEntry);
  }

  /**
   * Whether an entry precedes the current one.
   *
   * @returns Whether `back()` has an entry to go to.
   */
  public get canGoBack(): boolean {
    return this.index > 0;
  }

  /**
   * Moves to the previous entry, as a script does: the move can be prevented.
   *
   * @returns The promises of the navigation, rejected with an `InvalidStateError` without a previous entry.
   */
  public back(): NavigationResult {
    return this.traverseTo(this.history[this.index - 1]?.key ?? '');
  }

  /**
   * Navigates to an URL.
   *
   * @param url - The URL.
   * @param options - The state, the info and the history behavior.
   * @returns The promises of the navigation.
   */
  public navigate(url: string, options: NavigationNavigateOptions = {}): NavigationResult {
    const replace = options.history === 'replace' || (options.history !== 'push' && url === this.history[this.index].url);
    return this.dispatch(url, { navigationType: replace ? 'replace' : 'push', state: options.state, info: options.info });
  }

  /**
   * Changes the state of the current entry, navigating nowhere.
   *
   * @param options - The state.
   */
  public updateCurrentEntry({ state }: NavigationUpdateCurrentEntryOptions): void {
    this.history[this.index].state = state;
  }

  /**
   * Asks for the document again, as `location.reload()` does in the browser: the `navigate` event tells it, and the router
   * leaves it alone. No document is loaded in a spec, whose page stays as it was: `router.navigate(url, { force: true })`
   * is what creates it again.
   *
   * @param options - The info and the new state.
   * @returns The promises of the navigation.
   */
  public reload(options: NavigationReloadOptions = {}): NavigationResult {
    const { url, state } = this.history[this.index];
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
    const { url, state } = this.history[index];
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
    const index = this._closing ? -1 : this.history.findIndex(entry => entry.key === key);
    if (index === -1) {
      const invalid = Promise.reject(new DOMException('No entry has the key', 'InvalidStateError'));
      invalid.catch(() => undefined);
      return { committed: invalid, finished: invalid };
    }

    const { url, state } = this.history[index];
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
    this.transition = null;
    let intercepted = false;
    const handlers: (() => Promise<void>)[] = [];
    let over = false;
    const traverse = init.navigationType === 'traverse';
    const destination = traverse ? this.history[init.index!] : undefined;
    const toFragment = url.includes('#') && url.split('#')[0] === this.history[this.index].url.split('#')[0];
    const event = Object.assign(new Event('navigate', { cancelable: init.cancelable ?? !traverse }), {
      canIntercept: init.canIntercept ?? true,
      downloadRequest: init.downloadRequest ?? null,
      formData: init.formData ?? null,
      hashChange: false,
      navigationType: init.navigationType,
      info: init.info,
      signal: controller.signal,
      sourceElement: init.sourceElement ?? null,
      destination: { url, sameDocument: init.sameDocument ?? (traverse || toFragment), key: destination?.key ?? '', id: destination ? destination.id ?? destination.key : '', index: traverse ? init.index! : this.index + Number(init.navigationType === 'push'), getState: () => init.state },
      scroll: () => {
        // as the browser: once its handlers settle, a navigation scrolls no more
        if (over) {
          throw new DOMException('Finished', 'InvalidStateError');
        }

        this.scrolls.push(url);
      },
      intercept: (options: FakeInterceptOptions = {}) => {
        this.intercepted = options;
        intercepted = true;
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

    if (intercepted) {
      this.transition = { navigationType: init.navigationType, from: this.currentEntry };
    }

    if (init.navigationType === 'push') {
      this.history.splice(++this.index, Infinity, { url, state: init.state, key: this._key() });
    } else if (traverse) {
      this.index = init.index!;
    } else {
      const { key, id } = this.history[this.index];
      // a replace is a new entry with the same key, a reload the same entry
      this.history[this.index] = { url, state: init.state, key, id: init.navigationType === 'replace' ? `id-${this._ids++}` : id };
    }

    // superseded, it is rejected at once, whatever its handlers wait for
    const superseded = new Promise<never>((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason)));
    const finished = Promise.race([superseded, Promise.all(handlers.map(handler => handler())).then(() => {
      over = true;
      if (intercepted && !controller.signal.aborted) {
        this.transition = null;
        this.dispatchEvent(new Event('navigatesuccess'));
      }
    })]);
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
