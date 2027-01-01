import { CustomDirective, Directive, HostListener, Property, type InputSignal } from '@xaendar/core';
import { inject } from '@xaendar/di';
import { untracked } from '@xaendar/reactivity';
import { Router, type RouteTarget } from '@xaendar/router';
import { PrefetchLink, type PrefetchTrigger } from '../../models/prefetch-link/prefetch-link.model';

/**
 * Loads ahead what a link shows, so that following it shows the page at once: the classes of the lazy routes its URL
 * matches and, with `preloads`, the values they preload (`prefetch()` of `@xaendar/router`). On an `<a>`, next to
 * `@@routerLink` or with a plain `href`, it reads the `href` of the element; elsewhere give it the target with `to`.
 * Nothing is loaded for a reader asking to save data, nor on a connection as slow as 2G.
 *
 * @example
 * ```html
 * <a @@routerLink(to="/products") @@prefetch>Products</a>
 * <a href="{ router.href('/users/' + user.id) }" @@prefetch(preloads="{true}")>{ user.name }</a>
 * <a @@routerLink(to="/pricing") @@prefetch(on="visible")>Pricing</a>
 * ```
 */
@Directive({
  selector: 'prefetch'
})
export class PrefetchDirective<const To extends string = string> extends CustomDirective<HTMLElement> {
  /**
   * What the directive does for its element.
   */
  private _link: PrefetchLink | undefined;

  /**
   * When to load: `hover` (the pointer staying on the link, the focus, a touch) or `visible` (the link coming into
   * view, and each time it links to another path), read when the directive starts and at each event.
   */
  @Property<InputSignal<PrefetchTrigger>>('hover')
  public accessor on!: InputSignal<PrefetchTrigger>;

  /**
   * The target, as `router.navigate` takes it: `null` to read the `href` of the element. Checked against the routes of
   * the application once registered, as the one of `@@routerLink`.
   */
  @Property<InputSignal<RouteTarget<To> | null>>(null)
  public accessor to!: InputSignal<RouteTarget<To> | null>;

  /**
   * Whether the routes also preload their values, which the navigation then takes: no guard is called first.
   */
  @Property<InputSignal<boolean>>(false)
  public accessor preloads!: InputSignal<boolean>;

  public onInit(): void {
    this._link = new PrefetchLink(this, inject(this.element, Router), this.element);
    this._link.connect();
  }

  public onConnect(): void {
    // what inserts the element again (an effect) never depends on the trigger
    untracked(() => this._link?.connect());
  }

  public onDisconnect(): void {
    this._link?.disconnect();
  }

  public onDestroy(): void {
    this._link?.disconnect();
  }

  @HostListener('pointerenter')
  private _onPointerEnter(): void {
    this._link?.enter();
  }

  @HostListener('pointerleave')
  private _onPointerLeave(): void {
    this._link?.leave();
  }

  @HostListener('click')
  private _onClick(): void {
    // the link followed before the delay: the navigation loads its page, nothing is loaded twice
    this._link?.leave();
  }

  @HostListener('focusin')
  private _onFocusIn(): void {
    this._link?.reach();
  }

  @HostListener('touchstart', { passive: true })
  private _onTouchStart(): void {
    this._link?.reach();
  }
}
