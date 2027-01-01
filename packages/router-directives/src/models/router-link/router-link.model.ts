import { _REPLAYED_KEY } from '@xaendar/core';
import type { NavigateOptions, QueryHandling, QueryInput, Router } from '@xaendar/router';
import { endsSelection } from '../../utils/ends-selection/ends-selection.utils';
import { fromInnerControl } from '../../utils/inner-control/inner-control.utils';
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
   * Whether the active state also needs the query and the fragment of the link, and none of the parameters its `query`
   * removes (`null`).
   */
  readonly matchQuery: () => boolean;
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
 * element gets the role of a link and navigates on a click or `Enter`, as a link does, a button never submitting its
 * form: `Ctrl`, `Meta` or `Shift` (and the middle button) open the target in a new tab or window, `Alt` does nothing,
 * and the events of a control it holds (a button, a field, a link) stay that control's. Selecting its text
 * with the pointer follows nothing. A router that is not started (a browser without the Navigation API) loads the page.
 */
export class RouterLink {
  /**
   * Whether the element is a link, which has an `href` (`<a>`, of HTML or SVG, or `<area>`).
   */
  private readonly _link: boolean;

  /**
   * @param _inputs - The inputs of the link.
   * @param _router - The router of the document.
   * @param _element - The element holding the link.
   */
  public constructor(private readonly _inputs: RouterLinkInputs, private readonly _router: Router, private readonly _element: Element) {
    this._link = isLinkElement(_element);
    if (_element.localName === 'button' && !_element.hasAttribute('type')) {
      // in a form it would submit it where no listener prevents it: until its page is hydrated, or without a target
      _element.setAttribute('type', 'button');
    }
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
    return classes && this._isActive(false) ? classes : null;
  }

  /**
   * The `aria-current` of the element: `ariaCurrent` while its target is the current page, never a path below it.
   *
   * @returns The value, `null` for none.
   */
  public ariaCurrent(): string | null {
    return this._isActive(true) ? this._inputs.ariaCurrent() : null;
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

    if (event.button === 0 && this._follows(event)) {
      // a button of a form never submits it, whatever the key held
      event.preventDefault();
      // with `Shift` the browser extends the selection itself, while the click opens a new window
      if (event.shiftKey || !endsSelection(event)) {
        this._follow(to, event);
      }
    }
  }

  /**
   * Handles a click of another button than the main one: the middle button opens the target of an element that is no
   * link in a new tab, as it does for a link (which the browser follows by itself).
   *
   * @param event - The click.
   */
  public auxclick(event: MouseEvent): void {
    const to = this._inputs.to();
    if (!this._link && to !== null && event.button === 1 && !event.altKey && this._follows(event)) {
      this._open(to);
    }
  }

  /**
   * Handles a key pressed on the element: `Enter` follows an element that is no link as a click does (a link follows
   * it by itself).
   *
   * @param event - The key pressed.
   */
  public keydown(event: KeyboardEvent): void {
    const to = this._inputs.to();
    if (!this._link && to !== null && event.key === 'Enter' && this._follows(event)) {
      event.preventDefault();
      this._follow(to, event);
    }
  }

  /**
   * Tells whether an event on an element that is no link is one of the link: neither prevented by another listener nor
   * coming from a control the element holds. An event replayed once the element is hydrated (`_REPLAYED_KEY`) comes
   * prevented by the replay, which the element follows as the one recorded.
   *
   * @param event - The click or the key pressed.
   * @returns Whether it is.
   */
  private _follows(event: MouseEvent | KeyboardEvent): boolean {
    const prevented = event.defaultPrevented && !(event as Partial<Record<typeof _REPLAYED_KEY, true>>)[_REPLAYED_KEY];
    return !prevented && !fromInnerControl(event, this._element);
  }

  /**
   * Follows the target as a link does: in a new tab or window with `Ctrl`, `Meta` or `Shift`, else in the page. Nothing
   * with `Alt`, which a link leaves to the browser, to download.
   *
   * @param to - The target.
   * @param event - The click or the key pressed.
   */
  private _follow(to: string, event: MouseEvent | KeyboardEvent): void {
    if (event.altKey) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      this._open(to);
    } else {
      this._navigate(to);
    }
  }

  /**
   * Opens the target in a new tab or window, which gets no reference to this one.
   *
   * @param to - The target.
   */
  private _open(to: string): void {
    const url = this._url(to);
    if (url !== null) {
      window.open(url, '_blank', 'noopener');
    }
  }

  /**
   * Tells whether the target is active. A target of the current page (`?…`, `#…`) names no page: active only with
   * `matchQuery`. Most links of a page are not active, and the signal of an input is created the first time it is read:
   * the path is compared before `exact` and `matchQuery` are read.
   *
   * @param exact - Whether only the target itself is active, whatever `exact` says.
   * @returns Whether it is active.
   */
  private _isActive(exact: boolean): boolean {
    const to = this._inputs.to();
    if (to === null) {
      return false;
    }

    const ofPage = /^[?#]/.test(to);
    if (!ofPage && (!this._router.isActive(to, { exact }) || (!exact && this._inputs.exact() && !this._router.isActive(to, { exact: true })))) {
      return false;
    }

    if (!this._inputs.matchQuery()) {
      return !ofPage;
    }

    const href = this._url(to);
    if (href === null) {
      return false;
    }

    // every parameter the link writes, with all its values, and its fragment when it has one: the URL shown may hold
    // others, which the link does not name
    const { searchParams, hash } = new URL(href, 'http://x');
    // read once: `getAll` walks the whole query for each name, and with `merge` the link holds the query of the visitor
    const own = Object.create(null) as Record<string, string[]>;
    searchParams.forEach((value, name) => {
      (own[name] ??= []).push(value);
    });
    const shown = this._router.queryAll();
    for (const name in own) {
      const values = own[name];
      const current = shown[name];
      if (current?.length !== values.length || values.some((value, i) => value !== current[i])) {
        return false;
      }
    }

    // a parameter the link leaves out on purpose (`null` in its `query`): active only without it
    for (const name in this._inputs.query()) {
      if (!own[name] && shown[name]) {
        return false;
      }
    }

    return hash === '' || hash.slice(1) === this._router.hash();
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
   * @returns The path, query and fragment of the URL, `null` for a target out of the application, which the router
   *   refuses: the element is then no link at all, rather than a binding throwing.
   */
  private _url(to: string): string | null {
    try {
      return this._router.href(to, { query: this._inputs.query(), queryHandling: this._inputs.queryHandling() });
    } catch {
      return null;
    }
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
      const url = this._url(to);
      if (url !== null) {
        location.assign(url);
      }

      return;
    }

    navigation.catch((error: unknown) => reportError(error));
  }
}
