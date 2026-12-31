import { collectTabbables, deepActiveElement, type FocusableElement, membersOf } from '@xaendar/internals/dom';

/**
 * Focuses the element of a container which gets the focus first: the first one with `autofocus` the browser can focus,
 * else the first one the Tab key reaches, the ones the components render in their shadow roots included. One that does not
 * take the focus leaves it to the next one the Tab key reaches.
 *
 * @param container - The container, itself excluded.
 * @param autofocus - Whether an element with `autofocus` comes first.
 * @returns `true` when an element took the focus.
 */
export function focusInitial(container: Element, autofocus: boolean): boolean {
  const tabbables = collectTabbables(container, { autofocus });
  const initial = autofocus ? tabbables.find(element => membersOf(element).hasAttribute('autofocus')) : undefined;
  return (initial !== undefined && takesFocus(initial)) || tabbables.some(takesFocus);
}

/**
 * Focuses an element and tells whether the focus moved: on it, or where it moves it (a listener, a trap bringing it
 * back). An element not focusable leaves it where it is, as a text that scrolls does in Safari.
 *
 * @param element - The element.
 * @returns `true` when the element took the focus, or already had it.
 */
export function takesFocus(element: FocusableElement): boolean {
  const held = deepActiveElement();
  membersOf(element).focus();
  const active = deepActiveElement();
  return active === element || active !== held;
}
