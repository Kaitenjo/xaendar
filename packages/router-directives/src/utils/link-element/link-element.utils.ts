/**
 * Tells whether an element is a link the browser follows by its `href`: an `<a>` (of HTML or of SVG, whose `href` the
 * browser follows alike) or an `<area>`. Read by its tag alone, which the elements of the server have too: they have no
 * namespace, and the server and the browser must agree.
 *
 * @param element - The element.
 * @returns Whether it is a link.
 */
export function isLinkElement(element: Element): boolean {
  return element.localName === 'a' || element.localName === 'area';
}
