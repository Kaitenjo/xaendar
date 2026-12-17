/**
 * Tells whether an element is a link of HTML, which the browser follows by its `href`: an `<a>` or an `<area>`. Read by
 * its tag, which the elements of the server have too.
 *
 * @param element - The element.
 * @returns Whether it is a link.
 */
export function isLinkElement(element: Element): boolean {
  return element.namespaceURI !== 'http://www.w3.org/2000/svg' && (element.localName === 'a' || element.localName === 'area');
}
