import { CustomDirective, Directive, HostAttribute, HostListener, Property, type InputSignal } from '@xaendar/core';
import { inject } from '@xaendar/di';
import { Router, type QueryHandling, type QueryInput, type RouteTarget } from '@xaendar/router';
import { RouterLink } from '../../models/router-link/router-link.model';

/**
 * Makes the element it is applied to a link to a route of the `Router` of `@xaendar/router`, the equivalent of
 * `routerLink` and `routerLinkActive` of Angular.
 *
 * On an `<a>` (an `<area>`, an `<a>` of SVG) it writes the `href` of the target, base of the application included
 * (`router.href()`), with the query given: the link opens in a new tab, is copied and crawled as any other, and the
 * router intercepts its navigation in the page. The options a link cannot carry (`data`, `replace`, `force`, `viewTransition`,
 * `scroll: 'preserve'`) make a plain click navigate through `router.navigate()`; a click with a modifier key, a `target`
 * or a `download` stays the browser's. Any other element gets `role="link"` and `tabindex="0"`, and navigates on a click
 * or `Enter` as a link does (a new tab or window with `Ctrl`, `Meta`, `Shift` or the middle button), leaving to a
 * button, a field or a link it holds their own clicks and keys: prefer an `<a>`.
 *
 * While its target is active (the paths below it too, unless `exact`) the element gets `activeClass`; while it is the
 * current page, `aria-current="page"`. A target of the current page (`?…`, `#…`) is never active, unless `matchQuery`
 * makes the query and the fragment of the link part of what is compared. Everything is written
 * as `@HostAttribute` of a directive: the template rendering the element wins over it (an `href` or an `aria-current`
 * bound there stays), and the server writes it into the page. A router that is not started (a browser without the
 * Navigation API) leaves the links to the browser, an element that is no link loading the page.
 *
 * @example
 * ```html
 * @import { RouterLinkDirective } from '@xaendar/router-directives'
 *
 * <nav>
 *   <a @@routerLink(to="/" exact="{true}" activeClass="active")>Home</a>
 *   <a @@routerLink(to="/users" activeClass="active")>Users</a>
 *   <a @@routerLink(to="?" query="{ { page: page() + 1 } }" queryHandling="merge")>Next page</a>
 *   <a @@routerLink(to="?" query="{ { tab: null } }" matchQuery="{true}" activeClass="active")>All</a>
 *   <a @@routerLink(to="?tab=posts" matchQuery="{true}" activeClass="active")>Posts</a>
 *   <a @@routerLink(to="/fr/about" scroll="preserve")>Français</a>
 * </nav>
 * ```
 */
@Directive({
  selector: 'routerLink'
})
export class RouterLinkDirective<const To extends string = string> extends CustomDirective<HTMLElement> {
  /**
   * The link, created at the start of the directive with the router of its element (`onInit`, before the host bindings).
   */
  private _link: RouterLink | undefined;

  /**
   * The target, as `router.navigate()` takes it: a path from the root of the application (`/users/42`), or `?…`/`#…`
   * resolved against the current URL; `null`, the default, for no link (no `href`, no role, clicks ignored). Checked
   * against the routes of the application once registered (`Register` of `@xaendar/router`), a static value as its
   * literal.
   */
  @Property<InputSignal<RouteTarget<To> | null>>(null)
  public accessor to!: InputSignal<RouteTarget<To> | null>;

  /**
   * The query added to the target's, winning over it (`null` and `undefined` values left out).
   */
  @Property<InputSignal<QueryInput | undefined>>(undefined)
  public accessor query!: InputSignal<QueryInput | undefined>;

  /**
   * How the query of the current URL is handled: `replace` (the default), `merge` or `preserve`.
   */
  @Property<InputSignal<QueryHandling | undefined>>(undefined)
  public accessor queryHandling!: InputSignal<QueryHandling | undefined>;

  /**
   * The state of the history entry (structured-cloneable), which `router.data()` gives: a click navigates through
   * `router.navigate()` to set it.
   */
  @Property<InputSignal<unknown>>(undefined)
  public accessor data!: InputSignal<unknown>;

  /**
   * Whether the navigation replaces the current entry of the history, `false` by default.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor replace!: InputSignal<boolean>;

  /**
   * Whether the navigation runs even to the current URL, creating the elements of its routes again, `false` by default.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor force!: InputSignal<boolean>;

  /**
   * Whether the navigation runs in a view transition, `undefined` (the default) for what `withViewTransitions()`
   * says: the router animates only with that feature.
   */
  @Property<InputSignal<boolean | undefined>>(undefined)
  public accessor viewTransition!: InputSignal<boolean | undefined>;

  /**
   * `'preserve'` to keep the scroll where it is (a switch of language), `'auto'` (the default) for the router's.
   */
  @Property<InputSignal<'auto' | 'preserve'>>('auto')
  public accessor scroll!: InputSignal<'auto' | 'preserve'>;

  /**
   * The classes given to the element while its target is active, none by default.
   */
  @Property<InputSignal<string | null>>(null)
  public accessor activeClass!: InputSignal<string | null>;

  /**
   * Whether only the target itself is active, not the paths below it, `false` by default.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor exact!: InputSignal<boolean>;

  /**
   * Whether the target is active only while the URL shown also holds the query of the link, each parameter with its
   * values, and its fragment when it has one: for the tabs, the filters and the pages a query tells apart, a target of
   * the current page (`?tab=posts`) included. A parameter `query` gives as `null` must be missing from the URL: the tab
   * showing all is `query="{ { tab: null } }"`. One the link does not name (`?utm_source=newsletter`) does not count.
   * `false` by default: the path alone decides.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor matchQuery!: InputSignal<boolean>;

  /**
   * The `aria-current` of the element while its target is the current page, `'page'` by default, `null` for none.
   */
  @Property<InputSignal<string | null>>('page')
  public accessor ariaCurrent!: InputSignal<string | null>;

  /**
   * Creates the link with the router of the element, in the browser and on the server.
   */
  public onInit(): void {
    this._link = new RouterLink(this, inject(this.element, Router), this.element);
  }

  /**
   * The `href` of a link.
   *
   * @returns The URL of the target, `null` for an element that is no link.
   */
  @HostAttribute('href')
  private get _href(): string | null {
    return this._link?.href() ?? null;
  }

  /**
   * The classes of the element while its target is active.
   *
   * @returns The classes, `null` for none.
   */
  @HostAttribute('class')
  private get _classes(): string | null {
    return this._link?.activeClasses() ?? null;
  }

  /**
   * The `aria-current` of the element while its target is the current page.
   *
   * @returns The value, `null` for none.
   */
  @HostAttribute('aria-current')
  private get _ariaCurrent(): string | null {
    return this._link?.ariaCurrent() ?? null;
  }

  /**
   * The role of an element that is no link.
   *
   * @returns `link`, `null` for a link.
   */
  @HostAttribute('role')
  private get _role(): string | null {
    return this._link?.role() ?? null;
  }

  /**
   * The `tabindex` of an element that is no link.
   *
   * @returns `0`, `null` for a link.
   */
  @HostAttribute('tabindex')
  private get _tabIndex(): number | null {
    return this._link?.tabIndex() ?? null;
  }

  /**
   * Follows the link on a click.
   *
   * @param event - The click.
   */
  @HostListener('click')
  private _onClick(event: MouseEvent): void {
    this._link?.click(event);
  }

  /**
   * Opens the target of an element that is no link in a new tab on a click of the middle button.
   *
   * @param event - The click.
   */
  @HostListener('auxclick')
  private _onAuxclick(event: MouseEvent): void {
    this._link?.auxclick(event);
  }

  /**
   * Follows an element that is no link on `Enter`.
   *
   * @param event - The key pressed.
   */
  @HostListener('keydown')
  private _onKeydown(event: KeyboardEvent): void {
    this._link?.keydown(event);
  }
}
