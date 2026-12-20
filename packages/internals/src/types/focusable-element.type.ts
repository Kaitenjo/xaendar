/**
 * An element the browser can focus: an HTML one, or an SVG or MathML one, which a `tabindex` makes focusable, as its
 * `href` does a link of SVG.
 */
export type FocusableElement = Element & HTMLOrSVGElement;
