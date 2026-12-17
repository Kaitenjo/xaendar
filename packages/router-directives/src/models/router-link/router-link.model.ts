import type { NavigateOptions, QueryHandling, QueryInput, Router } from '@xaendar/router';
import { isLinkElement } from '../../utils/link-element/link-element.utils';
import { isPlainClick } from '../../utils/plain-click/plain-click.utils';

/**
 * The inputs of a link to a route, read whenever needed: the input signals of `RouterLinkDirective`.
 */
export type RouterLinkInputs = {
  /**
   * The target, as `Router.navigate` takes it: a path from the root of the application, or `?…`/`#…` resolved against
   * the current URL; `null` for no link.
   */
  readonly to: () => string | null;
  /**
   * The query added to the target's.
   */
  readonly query: () => QueryInput | undefined;
  /**
   * How the query of the current URL is handled.
   */
  readonly queryHandling: () => QueryHandling | undefined;
  /**
   * The state of the history entry, structured-cloneable.
   */
  readonly data: () => unknown;
  /**
   * Whether the navigation replaces the current entry of the history.
   */
  readonly replace: () => boolean;
  /**
   * Whether the navigation runs even to the current URL, creating the elements of its routes again.
   */
  readonly force: () => boolean;
  /**
   * Whether the navigation runs in a view transition, `undefined` for what the router's options say.
   */
  readonly viewTransition: () => boolean | undefined;
  /**
   * `'preserve'` to keep the scroll where it is.
   */
  readonly scroll: () => 'auto' | 'preserve';
  /**
   * The classes given to the element while its target is active, none for `null` or `''`.
   */
  readonly activeClass: () => string | null;
  /**
   * Whether only the target itself is active, not the paths below it.
   */
  readonly exact: () => boolean;
  /**
   * The `aria-current` of the element while its target is the current page, `null` for none.
   */
  readonly ariaCurrent: () => string | null;
};

/**
 * A link to a route of a `Router`, from its inputs: what the element shows (`href`, active classes, `aria-current`, the
 * role of a link for an element that is none) and what its clicks and its `Enter` do.
 *
 * An `<a>` (or `<area>`) is followed as any link of the page: the router intercepts the navigation of the browser, so the
 * modifier keys, `target` and `download` keep their meaning. Only the options a link cannot carry (`data`, `replace`,
 * `force`, `viewTransition`, `scroll: 'preserve'`) make it navigate through `Router.navigate` on a plain click. Any other
 * element gets the role of a link and navigates on a click or `Enter`, opening a new window for a click with `Ctrl` or
 * `Meta`. A router that is not started (a browser without the Navigation API) loads the page.
 */
export class RouterLink {
  /**
   * Whether the element is a link of HTML, which has an `href`.
   */
  private readonly _link: boolean;

  /**
   * @param _inputs - The inputs of the link.
   * @param _router - The router of the document.
   * @param _element - The element holding the link.
   */
  public constructor(private readonly _inputs: RouterLinkInputs, private readonly _router: Router, private readonly _element: Element) {
    this._link = isLinkElement(_element);
  }

  /**
   * The `href` of the element: the URL of the target, base of the application included, on a link only.
   *
   * @returns The `href`, `null` for an element that is no link or a link without target.
   */
  public href(): string | null {
    const to = this._inputs.to();
    return this._link && to !== null ? this._url(to) : null;
  }

  /**
   * The role of the element: `link` for an element that is none and has a target.
   *
   * @returns The role, `null` to leave it to the element.
   */
  public role(): 'link' | null {
    return this._link || this._inputs.to() === null ? null : 'link';
  }

  /**
   * The `tabindex` of the element: `0` for an element that is no link and has a target, so that the keyboard reaches it.
   *
   * @returns The `tabindex`, `null` to leave it to the element.
   */
  public tabIndex(): 0 | null {
    return this.role() ? 0 : null;
  }

  /**
   * The classes the link gives its element: `activeClass` while its target is active (the paths below it too, unless
   * `exact`).
   *
   * @returns The classes, `null` for none.
   */
  public activeClasses(): string | null {
    const classes = this._inputs.activeClass();
    return classes && this._isActive(this._inputs.exact()) ? classes : null;
  }

  /**
   * The `aria-current` of the element: `ariaCurrent` while its target is the current page, never a path below it.
   *
   * @returns The value, `null` for none.
   */
  public ariaCurrent(): string | null {
    const value = this._inputs.ariaCurrent();
    return value !== null && this._isActive(true) ? value : null;
  }

  /**
   * Handles a click of the element.
   *
   * @param event - The click.
   */
  public click(event: MouseEvent): void {
    const to = this._inputs.to();
    if (to === null) {
      return;
    }

    if (this._link) {
      if (this._needsNavigate() && isPlainClick(event, this._element)) {
        event.preventDefault();
        this._navigate(to);
      }
      return;
    }

    if (event.button !== 0 || event.defaultPrevented) {
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      window.open(this._url(to), '_blank', 'noopener');
      return;
    }

    this._navigate(to);
  }

  /**
   * Handles a key pressed on the element: `Enter` follows an element that is no link as a click does (a link follows
   * it by itself).
   *
   * @param event - The key pressed.
   */
  public keydown(event: KeyboardEvent): void {
    const to = this._inputs.to();
    if (this._link || to === null || event.key !== 'Enter' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }

    event.preventDefault();
    this._navigate(to);
  }

  /**
   * Tells whether the target is active. A target of the current page (`?…`, `#…`) names no page: never active.
   *
   * @param exact - Whether only the target itself is active.
   * @returns Whether it is active.
   */
  private _isActive(exact: boolean): boolean {
    const to = this._inputs.to();
    return to !== null && !/^[?#]/.test(to) && this._router.isActive(to, { exact });
  }

  /**
   * Tells whether the link holds an option a link of HTML cannot carry, which only `Router.navigate` applies.
   *
   * @returns Whether a click navigates through the router.
   */
  private _needsNavigate(): boolean {
    const inputs = this._inputs;
    return inputs.data() !== undefined || inputs.replace() || inputs.force() || inputs.viewTransition() !== undefined || inputs.scroll() === 'preserve';
  }

  /**
   * Makes the URL of the target, with the query.
   *
   * @param to - The target.
   * @returns The path, query and fragment of the URL.
   */
  private _url(to: string): string {
    return this._router.href(to, { query: this._inputs.query(), queryHandling: this._inputs.queryHandling() });
  }

  /**
   * Navigates to the target with the options of the link: a router that is not started loads the page; an error of the
   * navigation (a guard throwing, a loading failing) is reported, as the browser reports the one of a link.
   *
   * @param to - The target.
   */
  private _navigate(to: string): void {
    const inputs = this._inputs;
    const options: NavigateOptions = {
      query: inputs.query(),
      queryHandling: inputs.queryHandling(),
      data: inputs.data(),
      replace: inputs.replace(),
      force: inputs.force(),
      viewTransition: inputs.viewTransition(),
      scroll: inputs.scroll()
    };
    let navigation: Promise<unknown>;
    try {
      navigation = this._router.navigate(to, options);
    } catch {
      location.assign(this._url(to));
      return;
    }

    navigation.catch((error: unknown) => reportError(error));
  }
}
