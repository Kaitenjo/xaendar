import { _assertPortable, CustomDirective, Directive, Property } from '@xaendar/core';
import { InputSignal } from '@xaendar/core/signals';
import { movePortal, openPortal, resolvePortalTarget } from '../../utils/portal/portal.utils';

/**
 * Renders the element it is applied to elsewhere in the DOM, at the end of a target (the body of the document by
 * default), keeping it part of its template: its bindings, its listeners, its effects and the directives it applies
 * follow the component, which removes it with the context rendering it. It is moved into an `<xd-portal>` whose shadow
 * root adopts the stylesheets of the component, so its rules keep applying; the properties it inherits, custom
 * properties included, come from the target, and `:host`, `::part()` and the slots of the component no longer reach it.
 *
 * The server renders the element in its place: the browser moves it once it hydrates. Prefer the top layer of the
 * platform (`popover`, `<dialog>` with `showModal()`) for what only has to be above the page.
 *
 * @example
 * ```html
 * <aside @@portal class="drawer">…</aside>
 * <div @@portal(target="#overlays") class="toast">{ message() }</div>
 * ```
 */
@Directive({
  selector: 'portal'
})
export class PortalDirective extends CustomDirective<HTMLElement> {
  /**
   * Where the element is moved: an element, a CSS selector matched in the document, or the body of the document when
   * left out. A change moves it into the new target.
   */
  @Property<InputSignal<Element | string | undefined>>(undefined)
  public accessor target!: InputSignal<Element | string | undefined>;
  /**
   * The element holding the content in the target, `null` until it is moved.
   */
  private _holder: HTMLElement | null = null;

  /**
   * Moves the element, once rendered, into the target, and again whenever the target changes.
   */
  public afterRender(): void {
    _assertPortable(this);
    this.effect(() => {
      const target = resolvePortalTarget(this.target());
      this._holder ? movePortal(this._holder, target) : this._holder = openPortal(this.element, target);
    });
  }

  /**
   * Removes the holder, with the element, from the target: the runtime removes only the nodes still in their place.
   */
  public onDestroy(): void {
    this._holder?.remove();
    this._holder = null;
  }
}
