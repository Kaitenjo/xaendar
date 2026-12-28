import { CustomDirective, Directive, HostListener, Property, type InputSignal } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import { FocusTrap } from '../../models/focus-trap/focus-trap.model';

/**
 * Keeps the focus inside the element while `active`, as a modal dialog does: the Tab key goes from the last element it
 * reaches to the first one and back, and a focus moving outside, by the mouse or by code, is brought back. Activated,
 * it focuses the first element with `autofocus` (a title with `tabindex="-1"` too), else the first one the Tab key
 * reaches, else the element itself, while a focus already inside the element stays where it is; deactivated or
 * destroyed, it gives the focus back to the element holding it before. The elements the components render in their
 * shadow roots count, and a trap activated inside another one holds the focus until it is deactivated: closed
 * together, in whatever order, they give the focus back to the element holding it before the first one.
 *
 * A `<dialog>` opened with `showModal()` already keeps the focus, and makes the rest of the page inert: prefer it for
 * a modal dialog, and use the directive for what is not one (a drawer, a popup, an overlay moved by `@@portal`).
 * Nothing runs on the server.
 *
 * @example
 * ```html
 * @if (open()) {
 *   <div role="dialog" aria-modal="true" @@focusTrap>…</div>
 * }
 * <aside class="drawer" @@focusTrap(active="{ drawerOpen() }")>…</aside>
 * ```
 */
@Directive({
  selector: 'focusTrap'
})
export class FocusTrapDirective extends CustomDirective<HTMLElement> {
  /**
   * Whether the focus is kept inside the element: `true` by default.
   */
  @Property(true)
  public accessor active!: InputSignal<boolean>;
  /**
   * Whether the focus goes back, when the trap is deactivated or destroyed, to the element holding it when it was
   * activated, if still in the document: `true` by default.
   */
  @Property(true)
  public accessor restoreFocus!: InputSignal<boolean>;
  /**
   * The trap of the element, `null` until it renders.
   */
  private _trap: FocusTrap | null = null;

  /**
   * Activates the trap once the element rendered its content, and follows `active`.
   */
  public afterRender(): void {
    const trap = this._trap = new FocusTrap(this.element);
    this.effect(() => trap.update(this.active(), this.restoreFocus()));
  }


  /**
   * Keeps the focus inside the element: the Tab key goes round its elements.
   *
   * @param event - The `keydown`.
   */
  @HostListener('keydown')
  private _keep(event: KeyboardEvent): void {
    this._trap?.handleEvent(event);
  }

  /**
   * Brings back a focus moving outside the element.
   *
   * @param event - The `focusin` of the document.
   */
  @HostListener('document:focusin', { capture: true })
  private _bringBack(event: FocusEvent): void {
    this._trap?.handleEvent(event);
  }

  /**
   * Deactivates the trap as the component holding the container is removed with the DOM APIs, giving the focus back as
   * a deactivation does: suspended, it would keep the traps under it from handling the focus, and the list of the
   * active traps would hold it.
   */
  public onDisconnect(): void {
    this._trap?.update(false, untracked(this.restoreFocus));
  }

  /**
   * Activates the trap again, if active, as the component holding the container is inserted again.
   */
  public onConnect(): void {
    this._trap?.update(untracked(this.active), untracked(this.restoreFocus));
  }

  /**
   * Deactivates the trap.
   */
  public onDestroy(): void {
    this._trap?.update(false, this.restoreFocus());
    this._trap = null;
  }
}
