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
  for (let current: Element | null = element; current && current !== document.body && current !== document.documentElement; current = parentOf(current)) {
    if (SCROLLS.test(getComputedStyle(current).overflowY)) {
      return current;
    }
  }

  return null;
}

/**
 * Gives the element around another one, as the page lays them out.
 *
 * @param element - The element.
 * @returns The slot it is assigned to, its parent, or the host of its shadow root, `null` at the top.
 */
function parentOf(element: Element): Element | null {
  const parent = element.assignedSlot ?? element.parentNode;
  return parent instanceof ShadowRoot ? parent.host : parent as Element | null;
}
