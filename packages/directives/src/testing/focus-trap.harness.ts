import { focus, tab, whenStable } from '@xaendar/core/testing';
import { collectTabbables } from '@xaendar/internals/dom';
import { FocusTrapDirective } from '../directives/focus-trap/focus-trap.directive';
import { focusedElement, holdsFocus, requireDirective } from './harness.utils';

/**
 * The harness of an element `@@focusTrap` is applied to (see {@link focusTrapHarness}): what it reads comes from the
 * DOM (the element holding the focus, the elements the Tab key reaches); what it does acts as the user does, then
 * waits for `whenStable()`.
 */
export type FocusTrapHarness = {
  /**
   * The element the directive is applied to, which keeps the focus.
   */
  readonly container: HTMLElement;
  /**
   * The directive, whose inputs a test reads.
   */
  readonly directive: FocusTrapDirective;
  /**
   * Tells whether the trap keeps the focus: the input `active` of the directive.
   *
   * @returns `true` when the trap is active.
   */
  isActive(): boolean;
  /**
   * Tells whether the focus is inside the container: on it, on one of its descendants, or in the shadow root of a
   * component it holds.
   *
   * @returns `true` when an element of the container holds the focus.
   */
  holdsFocus(): boolean;
  /**
   * Gives the elements of the container the Tab key reaches, in its order, the ones the components render in their
   * shadow roots included: the ones the trap goes round.
   *
   * @returns The elements.
   */
  tabbables(): Element[];
  /**
   * Presses Tab on the element holding the focus (`tab` of `@xaendar/core/testing`): from the last element of the
   * container, the trap focuses the first one. Then waits for `whenStable()`.
   *
   * @returns The element holding the focus then, `null` when none does.
   */
  tab(): Promise<Element | null>;
  /**
   * Presses Shift+Tab on the element holding the focus: from the first element of the container, the trap focuses the
   * last one. Then waits for `whenStable()`.
   *
   * @returns The element holding the focus then, `null` when none does.
   */
  shiftTab(): Promise<Element | null>;
  /**
   * Focuses an element outside the container, as the mouse or code does (`focus` of `@xaendar/core/testing`): an active
   * trap brings the focus back to its first element. Then waits for `whenStable()`.
   *
   * @param element - The element to focus.
   * @returns The element holding the focus then, `null` when none does.
   */
  focusOutside(element: Element): Promise<Element | null>;
};

/**
 * Creates the harness of an element `@@focusTrap` is applied to, once the trap focused its first element: a test of a
 * dialog, a drawer or a popup checks that the Tab key goes round its elements and that the focus cannot leave it. The
 * promise resolves after `whenStable()`, since the trap focuses its content in a microtask after it starts.
 *
 * @example
 * ```ts
 * const fixture = createFixture(DialogComponent);
 * const trap = await focusTrapHarness(fixture.query('[role=dialog]')!);
 * const [first, , last] = trap.tabbables();
 *
 * expect(activeElement()).toBe(first);
 * expect(await trap.shiftTab()).toBe(last);
 * expect(await trap.tab()).toBe(first);
 * expect(await trap.focusOutside(document.body.querySelector('#outside')!)).toBe(first);
 * ```
 *
 * @param container - The element the directive is applied to.
 * @returns A promise of the harness.
 * @throws If `@@focusTrap` is not applied to the element: the promise rejects.
 */
export async function focusTrapHarness(container: Element): Promise<FocusTrapHarness> {
  const directive = requireDirective(container, FocusTrapDirective, 'focusTrapHarness', '@@focusTrap');
  const element = container as HTMLElement;
  await whenStable();
  return {
    container: element,
    directive,
    isActive: () => directive.active(),
    holdsFocus: () => holdsFocus(element),
    tabbables: () => collectTabbables(element),
    tab: async () => {
      tab();
      await whenStable();
      return focusedElement();
    },
    shiftTab: async () => {
      tab({ shift: true });
      await whenStable();
      return focusedElement();
    },
    focusOutside: async outside => {
      focus(outside);
      await whenStable();
      return focusedElement();
    }
  };
}
