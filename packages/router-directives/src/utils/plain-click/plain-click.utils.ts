/**
 * Tells whether a click asks to follow a link in the page: the main button without a modifier key (the browser opens a
 * new tab or window, or downloads, with one), not prevented by another listener, on an element opening its target in
 * the page (no `target` but `_self`) and downloading nothing.
 *
 * @param event - The click.
 * @param element - The element clicked, holding the link.
 * @returns Whether the page follows it.
 */
export function isPlainClick(event: MouseEvent, element: Element): boolean {
  const target = element.getAttribute('target');
  return event.button === 0
    && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey
    && !event.defaultPrevented
    && (!target || target.toLowerCase() === '_self')
    && !element.hasAttribute('download');
}
