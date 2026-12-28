import type { NoArgsVoidFunction } from '@xaendar/types';

/**
 * Remembers the scroll of an element and of the ones inside it, through the open shadow roots: the browser forgets it
 * once they leave the document.
 *
 * @param element - The element, still in the document.
 * @returns A function giving it back, once the element is in the document again.
 */
export function rememberScroll(element: Element): NoArgsVoidFunction {
  const scrolled: [Element, number, number][] = [];
  const visit = (one: Element): void => {
    const { scrollLeft, scrollTop, shadowRoot } = one;
    if (scrollLeft || scrollTop) {
      scrolled.push([one, scrollLeft, scrollTop]);
    }

    shadowRoot?.querySelectorAll('*').forEach(visit);
  };
  visit(element);
  element.querySelectorAll('*').forEach(visit);
  return () => {
    for (const [one, scrollLeft, scrollTop] of scrolled) {
      one.scrollLeft = scrollLeft;
      one.scrollTop = scrollTop;
    }
  };
}
