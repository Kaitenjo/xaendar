import { activeElement, focus, getDirective, press as pressKey, whenStable } from '@xaendar/core/testing';
import { collectTabbables, membersOf } from '@xaendar/internals/dom';
import { RovingFocusDirective } from '../directives/roving-focus/roving-focus.directive';
import { isAvailable } from '../models/roving-focus/roving-focus.model';
import { holdsFocus, requireDirective } from './harness.utils';

/**
 * The harness of an element `@@rovingFocus` is applied to (see {@link rovingFocusHarness}): what it reads comes from
 * the DOM, as the user and a test of the browser see it (the `tabindex` the group writes, the element holding the
 * focus); what it does acts as the user does, then waits for `whenStable()`.
 */
export type RovingFocusHarness = {
  /**
   * The element the directive is applied to, the container of the items.
   */
  readonly container: HTMLElement;
  /**
   * The directive, whose inputs a test reads.
   */
  readonly directive: RovingFocusDirective;
  /**
   * Gives the items the arrow keys move the focus among: the descendants of the container matching `items` of the
   * directive, disabled (`disabled`, `aria-disabled="true"`), hidden, inert and not shown ones left out, as the ones of
   * a group nested in the container (another element `@@rovingFocus` is applied to).
   *
   * @returns The items, in the order of the document.
   */
  items(): HTMLElement[];
  /**
   * Gives the active item, the one the Tab key reaches: the element matching `items` with `tabindex="0"`.
   *
   * @returns The active item, `null` when there is none.
   */
  active(): HTMLElement | null;
  /**
   * Gives the elements matching `items` the Tab key stops at, in the order it reaches them: a single one, the active
   * item, while the group is a single stop of the Tab key, as the patterns of WAI-ARIA ask.
   *
   * @returns The elements the Tab key reaches among the ones matching `items`.
   */
  tabStops(): HTMLElement[];
  /**
   * Focuses an item, as the mouse or code does (`focus` of `@xaendar/core/testing`, refusing what the browser
   * refuses): the group makes it the active item. Then waits for `whenStable()`.
   *
   * @param item - The item, or its index among `items()`.
   * @returns Whether the item took the focus.
   * @throws A `RangeError` when no item has the index given.
   */
  focusItem(item: number | HTMLElement): Promise<boolean>;
  /**
   * Presses keys on the element holding the focus in the container (`press` of `@xaendar/core/testing`, in the syntax
   * of the key filters: `'arrowright'`, `'home'`, `'end'`, `'shift.tab'`), after focusing the active item when the focus
   * is outside the container, as the Tab key would have; on the container when it holds no item. Then waits for
   * `whenStable()`.
   *
   * @param keys - The key and its modifiers, separated by dots.
   * @returns The `keydown` dispatched, whose `defaultPrevented` tells whether the group handled the key.
   */
  press(keys: string): Promise<KeyboardEvent>;
};

/**
 * Creates the harness of an element `@@rovingFocus` is applied to: a test of tabs, a menu, a listbox or a toolbar reads
 * the items and the active one, and moves the focus as the user does. Its reads are synchronous: after mounting, wait
 * for `whenStable()`, since the group writes the `tabindex` of the items once its element rendered them.
 *
 * The items are the descendants of the container: the group never looks into the shadow roots of the components it
 * holds. In happy-dom `dir="rtl"` does not change the computed `direction` the group reads to swap the arrow keys:
 * write `style.direction = 'rtl'` on the container, or an ancestor.
 *
 * @example
 * ```ts
 * const fixture = createFixture(TabsComponent);
 * await fixture.whenStable();
 * const tabs = rovingFocusHarness(fixture.query('[role=tablist]')!);
 *
 * await tabs.press('arrowright');
 * expect(tabs.active()).toBe(tabs.items()[1]);
 * expect(activeElement()).toBe(tabs.items()[1]);
 * expect(tabs.tabStops()).toEqual([tabs.items()[1]]);
 * ```
 *
 * @param container - The element the directive is applied to.
 * @returns The harness.
 * @throws If `@@rovingFocus` is not applied to the element.
 */
export function rovingFocusHarness(container: Element): RovingFocusHarness {
  const directive = requireDirective(container, RovingFocusDirective, 'rovingFocusHarness', '@@rovingFocus');
  const element = container as HTMLElement;
  const harness: RovingFocusHarness = {
    container: element,
    directive,
    items: () => found(element, directive).filter(item => isAvailable(item, element)),
    active: () => found(element, directive).find(item => item.getAttribute('tabindex') === '0') ?? null,
    tabStops: () => {
      const tabbables = new Set<Element>(collectTabbables(element));
      // The stop of an item delegating its focus is the element of its shadow root taking it
      return found(element, directive).filter(item => tabbables.has(item) || (item.shadowRoot?.delegatesFocus && collectTabbables(item).some(inner => tabbables.has(inner))));
    },
    focusItem: async item => {
      const target = typeof item === 'number' ? harness.items()[item] : item;
      if (!target) {
        throw new RangeError(`rovingFocusHarness: no item at index ${item}, the group holding ${harness.items().length}`);
      }

      const focused = focus(target);
      await whenStable();
      return focused;
    },
    press: async keys => {
      if (!holdsFocus(element)) {
        const active = harness.active();
        if (active) {
          focus(active);
        }
      }

      const event = pressKey(keys, holdsFocus(element) ? activeElement()! : element);
      await whenStable();
      return event;
    }
  };

  return harness;
}

/**
 * Gives the descendants of the container matching the selector of the items, outside the groups it holds: an element
 * a group nested in it holds is that group's.
 *
 * @param container - The element the directive is applied to.
 * @param directive - The directive.
 * @returns The elements, in the order of the document.
 */
function found(container: HTMLElement, directive: RovingFocusDirective): HTMLElement[] {
  return Array.from(membersOf(container).querySelectorAll<HTMLElement>(directive.items())).filter(element => {
    for (let parent = element.parentElement!; parent !== container; parent = membersOf(parent).parentElement!) {
      if (getDirective(parent, RovingFocusDirective)) {
        return false;
      }
    }

    return true;
  });
}
