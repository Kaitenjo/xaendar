/**
 * The elements handling clicks and keys by themselves: links, form controls, and any element the keyboard reaches.
 */
const CONTROLS = 'a[href],area[href],button,input,select,textarea,summary,label,iframe,[tabindex],[contenteditable]:not([contenteditable="false"])';

/**
 * Tells whether an event comes from a control inside an element: a click or a key meant for a button, a field or a link
 * the element holds, at any depth (its shadow roots included), which the element must not take as its own.
 *
 * @param event - The event, dispatched on the element or bubbling to it.
 * @param element - The element.
 * @returns Whether a control between the target of the event and the element (excluded) handles it.
 */
export function fromInnerControl(event: Event, element: Element): boolean {
  const path = event.composedPath();
  for (let i = 0; i < path.length && path[i] !== element; i++) {
    if ((path[i] as Partial<Element>).matches?.(CONTROLS)) {
      return true;
    }
  }

  return false;
}
