import { _peekInput, CustomDirective, Directive, onLeave, Property, type InputSignal } from '@xaendar/core';
import { RowMotion } from '../../models/row-motion/row-motion.model';
import type { ElementAnimation } from '../../types/element-animation.type';
import type { ElementMove } from '../../types/element-move.type';
import { enterElement, leaveElement } from '../../utils/element-animation/element-animation.utils';

/**
 * Animates an element as it enters the DOM, as it leaves it, or both, and the row of a `@for` as it moves to a new place:
 * `enter`, `leave` and `move` are each one CSS class or more, separated by spaces, or a function animating the element, and
 * one left empty is not animated.
 *
 * Entering, once the element is rendered, it gets the class of `enter`, removed at the end of the CSS animations or
 * transitions the class runs on the element itself, or it is given to the function. A class added to an element just
 * inserted runs its `@keyframes` animations; a transition needs a style to start from, which `@starting-style` gives.
 * On a page rendered on the server, the server writes the class into the HTML, so the browser runs the animation as it
 * loads the page; the hydration does not start it again, it only removes the class once the animation ends.
 *
 * Leaving, when the `@if`, the `@switch`, the `@for` or the structural directive rendering the element removes it, the
 * element stays until the CSS animations or transitions of the class of `leave` end on the element itself, or until the
 * promise of the function settles (see `onLeave`). Meanwhile it is `inert`: it takes no focus nor click, and the screen
 * readers skip it. Removed while it still enters or moves, it loses the classes of `enter` or of `move` first. It leaves
 * at once when it runs no animation nor transition, and never waits longer than its CSS times, with a margin, nor than the limit of the
 * runtime (5 seconds). Only the element at the top of the block removed waits: an element inside it leaves with it. The
 * exit is registered when `leave` holds an animation as the directive starts, and goes with the directive: once a
 * conditional binding no longer applies it, the element leaves at once.
 *
 * Moving, when a `@for` reorders, adds or removes rows, or when a row that waited to leave is gone, the element at the top
 * of a row slides from its old place to the new one: the class of `move` declares the transition of its `translate`, the
 * function gets how far it was. Only its place is animated, not its size, and only for the changes of the rows beside it.
 * It is read as the directive starts, as `leave` is: empty by then, the row is not followed.
 *
 * The classes of `enter` and of `move` are removed at the end even when the element has them in its own `class`: a class it
 * has to keep goes there alone.
 *
 * With `prefers-reduced-motion: reduce` nothing is animated, unless `ignoreReducedMotion` is bound to `true`.
 *
 * @example
 * ```html
 * @import { AnimationDirective } from '@xaendar/directives'
 *
 * <li @@animation(enter="fade-in" leave="fade-out" move="slide")>{ item.name }</li>
 * <section @@animation(enter="{slideIn}" leave="{slideOut}")>…</section>
 * ```
 */
@Directive({ 
  selector: 'animation' 
})
export class AnimationDirective extends CustomDirective<HTMLElement> {
  /**
   * The classes the element gets while it enters, or the function animating it: none by default.
   */
  @Property<InputSignal<ElementAnimation>>('')
  public accessor enter!: InputSignal<ElementAnimation>;
  /**
   * The classes the element gets while it leaves, or the function animating it: none by default.
   */
  @Property<InputSignal<ElementAnimation>>('')
  public accessor leave!: InputSignal<ElementAnimation>;
  /**
   * The classes the element of a row gets while it moves to its new place, or the function animating it: none by default.
   */
  @Property<InputSignal<ElementMove>>('')
  public accessor move!: InputSignal<ElementMove>;
  /**
   * Whether the element is animated even when the user asked the system to reduce the motion.
   */
  @Property(false)
  public accessor ignoreReducedMotion!: InputSignal<boolean>;

  /**
   * What animates the moves of the element, `undefined` without a `move`.
   */
  private _rows?: RowMotion;

  /**
   * Starts the entry of the element, and registers its exit, reading the animation of the exit when it starts.
   *
   * N.B. Deliberate, to save memory: the inputs are peeked at, here and in {@link afterRender}, since reading one creates
   * its signal, which every row of a list would keep for each input its template leaves out.
   */
  public onInit(): void {
    // The directive itself tells whether the reduced motion is ignored, its input read only when the system asks for it
    enterElement(this.element, _peekInput(this, 'enter'), this);
    // An element without exit leaves as any other, marking no scope
    if (_peekInput(this, 'leave')) {
      onLeave(this.element, () => {
        this._rows?.release(this.element);
        return leaveElement(this.element, this.leave(), this);
      });
    }
  }

  /**
   * Follows the element among the rows beside it, in the browser alone: the server never calls it.
   */
  public afterRender(): void {
    if (_peekInput(this, 'move')) {
      this._rows = RowMotion.add(this.element, this);
    }
  }

  /**
   * Stops following the element.
   */
  public onDestroy(): void {
    this._rows?.remove(this.element);
  }
}
