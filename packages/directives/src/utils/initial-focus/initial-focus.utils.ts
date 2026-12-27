import { collectTabbables, type FocusableElement } from '@xaendar/internals';

/**
 * Finds the element of a container which gets the focus first: the first one with `autofocus` the browser can focus, or
 * the first one the Tab key reaches, the ones the components render in their shadow roots included.
 *
 * @param container - The container, itself excluded.
 * @param autofocus - Whether an element with `autofocus` comes first.
 * @returns The element, `undefined` when the container holds none.
 */
export function findInitialFocus(container: Element, autofocus: boolean): FocusableElement | undefined {
  const tabbables = collectTabbables(container, { autofocus });
  return (autofocus ? tabbables.find(element => element.hasAttribute('autofocus')) : undefined) ?? tabbables[0];
}
