import { membersOf } from '../form-members/form-members.util';

/**
 * Gives the inline style of an element, HTML, SVG or MathML, which all have the one of an `HTMLElement`: a `<form>` gives
 * in place of its `style` its field of that name or `id` (see {@link membersOf}).
 *
 * @param element - The element.
 * @returns Its inline style.
 */
export function inlineStyleOf(element: Element): CSSStyleDeclaration {
  return membersOf(element as HTMLElement).style;
}
