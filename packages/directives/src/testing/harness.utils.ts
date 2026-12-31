import type { CustomDirective } from '@xaendar/core';
import { activeElement, getDirective } from '@xaendar/core/testing';
import { membersOf } from '@xaendar/internals/dom';
import type { Constructor } from '@xaendar/types';

/**
 * Finds the directive a harness drives on its element, throwing when it is not applied: a harness of an element
 * without its directive would read a DOM nothing manages, and its assertions would fail far from the mistake.
 *
 * @template D - The class of the directive.
 * @param element - The element the directive is applied to.
 * @param Directive - The class of the directive.
 * @param harness - The name of the harness, which the error names.
 * @param selector - The directive as a template applies it (`@@rovingFocus`), which the error names.
 * @returns The directive.
 * @throws If no directive of the class is applied to the element.
 */
export function requireDirective<D extends CustomDirective>(element: Element, Directive: Constructor<D>, harness: string, selector: string): D {
  const directive = getDirective(element, Directive);
  if (!directive) {
    const { localName, id } = membersOf(element);
    throw new Error(`${harness}: ${selector} is not applied to <${localName}${id ? ` id="${id}"` : ''}>: give the harness the element the template applies the directive to`);
  }

  return directive;
}

/**
 * Tells whether the focus is inside an element, as the user sees it: on the element itself, on one of its descendants,
 * on an element projected into one of its slots, or inside the shadow root of one of them, through the slots and the
 * hosts holding the element focused.
 *
 * @param element - The element.
 * @returns `true` when the element, or an element inside it, holds the focus.
 */
export function holdsFocus(element: Element): boolean {
  for (let node = activeElement(); node; node = slotOf(node) ?? membersOf(node).parentElement ?? (membersOf(node).getRootNode() as Partial<ShadowRoot>).host ?? null) {
    if (node === element) {
      return true;
    }
  }

  return false;
}

/**
 * Gives the slot of its parent's shadow root an element is assigned to, looked up among the slots since happy-dom
 * has no `assignedSlot`.
 *
 * @param element - The element.
 * @returns The slot, or `null` when the parent has no shadow root or assigns the element to none of its slots.
 */
function slotOf(element: Element): HTMLSlotElement | null {
  const root = membersOf(membersOf(element).parentElement)?.shadowRoot;
  return root ? Array.from(root.querySelectorAll('slot')).find(slot => slot.assignedElements().includes(element)) ?? null : null;
}

/**
 * Gives the element holding the focus, `null` when no element does (`document.body` active), as `tab` of
 * `@xaendar/core/testing` gives it.
 *
 * @returns The element holding the focus, or `null`.
 */
export function focusedElement(): Element | null {
  const active = activeElement();
  return active === document.body ? null : active;
}
