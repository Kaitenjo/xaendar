import { CustomDirective, Directive, HostAttribute, Property, type InputSignal } from '@xaendar/core';
import { exposeSharedElement, forgetSharedName, hasSharedName, SHARED_PART, toSharedStyle } from '../../utils/shared-element/shared-element.utils';

/**
 * Names the element it is applied to for the view transitions of the document: when one replaces what the page shows, the
 * element of the old view and the one of the new view with the same name are the same to the user, and the browser moves
 * and resizes the first one into the second. It works through the shadow roots, where the browsers ignore a
 * `view-transition-name` of the component.
 *
 * It animates nothing by itself: the transition is the one of `document.startViewTransition`, around the change of a
 * signal, or of the router with `withViewTransitions()`. The stylesheet of the document styles it, by name
 * (`::view-transition-group(photo-3)`) or all of them together (`::view-transition-group(*.xd-shared-element)`).
 *
 * A name is given once among the elements the page shows at the same time: the browser finding it twice skips the
 * transition, telling so in the console. Without a name (`null`, `undefined`, an empty text) the element takes no part
 * in the transitions, so a list still shown beside the detail gives `null` to the item it opened. Each name has the
 * browser take a picture of its element: name the ones that move, not every row of a long list.
 *
 * @example
 * ```html
 * @import { SharedElementDirective } from '@xaendar/directives'
 *
 * <!-- the list -->
 * <img @@sharedElement(name="{`photo-${photo.id}`}") src="{photo.thumbnail}" alt="" />
 * <!-- the detail, in another component -->
 * <img @@sharedElement(name="{`photo-${id()}`}") src="{photo().url}" alt="" />
 * ```
 */
@Directive({
  selector: 'sharedElement'
})
export class SharedElementDirective extends CustomDirective<HTMLElement> {
  /**
   * The name the element shares with the one taking its place, any text or number: none by default.
   */
  @Property<InputSignal<string | number | null | undefined>>(undefined)
  public accessor name!: InputSignal<string | number | null | undefined>;

  /**
   * The part the stylesheet of the document selects the element with, while it has a name.
   *
   * @returns The part, `undefined` without a name.
   */
  @HostAttribute('part')
  private get _part(): string | undefined {
    return hasSharedName(this.name()) ? SHARED_PART : undefined;
  }

  /**
   * The custom property giving the name to the stylesheet of the document.
   *
   * @returns The declaration, `undefined` without a name.
   */
  @HostAttribute('style')
  private get _style(): string | undefined {
    return toSharedStyle(this.name());
  }

  /**
   * Lets the document reach the element, in the browser alone.
   */
  public afterRender(): void {
    this._expose();
  }

  /**
   * Lets the document reach the element again, as the component holding it is inserted elsewhere.
   */
  public onConnect(): void {
    this._expose();
  }

  /**
   * Frees the name for the element taking the place of this one, also while this one leaves.
   */
  public onDestroy(): void {
    forgetSharedName(this.element);
  }

  /**
   * Exposes the element once the code running is done: in its place by then (`@@portal` moves it as it starts), and before
   * the browser reads the new view of a transition.
   */
  private _expose(): void {
    queueMicrotask(() => exposeSharedElement(this.element));
  }
}
