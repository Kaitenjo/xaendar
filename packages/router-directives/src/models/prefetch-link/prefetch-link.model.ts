import { prefetch, type Router } from '@xaendar/router';

/**
 * When `@@prefetch` loads what its link shows: once the pointer stays on it, it takes the focus or a finger touches
 * it (`hover`), or as soon as it comes into view (`visible`).
 */
export type PrefetchTrigger = 'hover' | 'visible';

/**
 * How long the pointer stays on a link before what it shows is loaded, in milliseconds: a pointer crossing the link
 * on its way elsewhere loads nothing.
 */
export const HOVER_DELAY = 80;

/**
 * The inputs of `@@prefetch`, as getters.
 */
export type PrefetchLinkInputs = {
  readonly on: () => PrefetchTrigger;
  readonly to: () => string | null;
  readonly preloads: () => boolean;
};

/**
 * What `@@prefetch` does for its element: it loads ahead what a navigation to the link will ask for (`prefetch()` of
 * `@xaendar/router`), when its trigger tells that the navigation is likely.
 */
export class PrefetchLink {
  /**
   * The timer of the pointer staying on the link.
   */
  private _timer: ReturnType<typeof setTimeout> | undefined;
  /**
   * What tells when the link comes into view.
   */
  private _observer: IntersectionObserver | undefined;

  /**
   * @param _inputs - The inputs of the directive.
   * @param _router - The router of the element.
   * @param _element - The element.
   */
  constructor(private readonly _inputs: PrefetchLinkInputs, private readonly _router: Router, private readonly _element: HTMLElement) {}

  /**
   * Starts watching the link come into view, with the `visible` trigger: once seen it is watched no more.
   */
  public connect(): void {
    if (this._inputs.on() !== 'visible' || this._observer || typeof IntersectionObserver === 'undefined') {
      return;
    }

    this._observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        this.disconnect();
        this.load();
      }
    });
    this._observer.observe(this._element);
  }

  /**
   * Stops watching the link and waiting for the pointer.
   */
  public disconnect(): void {
    this.leave();
    this._observer?.disconnect();
    this._observer = undefined;
  }

  /**
   * The pointer enters the link: with the `hover` trigger, what it shows is loaded if it stays.
   */
  public enter(): void {
    if (this._inputs.on() === 'hover' && this._timer === undefined) {
      this._timer = setTimeout(() => {
        this._timer = undefined;
        this.load();
      }, HOVER_DELAY);
    }
  }

  /**
   * The pointer leaves the link before the delay: nothing is loaded.
   */
  public leave(): void {
    clearTimeout(this._timer);
    this._timer = undefined;
  }

  /**
   * The link takes the focus or is touched: with the `hover` trigger, what it shows is loaded at once.
   */
  public reach(): void {
    if (this._inputs.on() === 'hover') {
      this.leave();
      this.load();
    }
  }

  /**
   * Loads what the link shows: the target given, else the `href` of the element. Nothing for a reader asking to save
   * data, nor for an element without either.
   */
  public load(): void {
    if ((navigator as { readonly connection?: { readonly saveData?: boolean } }).connection?.saveData) {
      return;
    }

    const to = this._inputs.to();
    const href = to === null ? this._element.getAttribute('href') : null;
    const target = to ?? (href === null ? null : toUrl(href, this._element.baseURI));
    if (target !== null) {
      void prefetch(this._router, target, { preloads: this._inputs.preloads() });
    }
  }
}

/**
 * Reads the `href` of an element as an URL.
 *
 * @param href - The attribute.
 * @param base - The base URL of the element.
 * @returns The URL, `null` when the attribute is no URL.
 */
function toUrl(href: string, base: string): URL | null {
  try {
    return new URL(href, base);
  } catch {
    return null;
  }
}
