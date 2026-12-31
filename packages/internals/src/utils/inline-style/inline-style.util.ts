/**
 * Gives the inline style of an element, HTML, SVG or MathML, which all have the one of an `HTMLElement`: a `<form>` gives
 * in place of its `style` its field of that name or `id`, and the style is then read from the class of the elements.
 *
 * @param element - The element.
 * @returns Its inline style.
 */
export function inlineStyleOf(element: Element): CSSStyleDeclaration {
  const { style } = element as HTMLElement;
  return 'setProperty' in style ? style : Reflect.get(HTMLElement.prototype, 'style', element) as CSSStyleDeclaration;
}
