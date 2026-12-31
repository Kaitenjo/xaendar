import { membersOf } from '@xaendar/internals/dom';

/**
 * The values of `overflow-y` that let the user scroll an element.
 */
const SCROLLS = /^(auto|scroll|overlay)$/;

/**
 * Finds what scrolls an element: the element itself, or the nearest one around it whose `overflow` lets it, through the
 * slots and the shadow roots, as the page lays them out.
 *
 * @param element - The element.
 * @returns What scrolls, `null` when only the page does.
 */
export function findScroller(element: Element): Element | null {
  for (let current: Element | null = element; current && current !== document.documentElement; current = parentOf(current)) {
    // The page takes the overflow of the body, unless the root has its own, on either axis
    if (current === document.body && getComputedStyle(document.documentElement).overflow === 'visible') {
      break;
    }

    if (SCROLLS.test(getComputedStyle(current).overflowY) && !growsWith(current, element)) {
      return current;
    }
  }

  return null;
}

/**
 * Tells what is higher than the window and shows an element whole without scrolling: it grew with it, as the box of a wide
 * table does, whose `overflow-y` is `auto` only because CSS wants it so with its `overflow-x`, and something around it
 * scrolls. The end of the element is read, and not `scrollHeight`, which a menu opened in the last row makes higher.
 *
 * @param scroller - What may scroll the element: the element itself, or one around it.
 * @param element - The element.
 * @returns `true` when it does.
 */
function growsWith(scroller: Element, element: Element): boolean {
  const members = membersOf(scroller);
  const { clientHeight, clientTop, scrollHeight, scrollTop } = members;
  if (clientHeight <= innerHeight) {
    return false;
  }

  const end = scroller === element ? scrollHeight : membersOf(element).getBoundingClientRect().bottom - members.getBoundingClientRect().top - clientTop + scrollTop;
  // `clientHeight` is rounded, the place of the end is not
  return end < clientHeight + 1;
}

/**
 * Gives the element around another one, as the page lays them out.
 *
 * @param element - The element.
 * @returns The slot it is assigned to, its parent, or the host of its shadow root, `null` at the top.
 */
function parentOf(element: Element): Element | null {
  const { assignedSlot, parentNode } = membersOf(element);
  const parent = assignedSlot ?? parentNode;
  return parent instanceof ShadowRoot ? parent.host : parent as Element | null;
}
