import type { ElementNamespace } from '../../types/element-namespace.type';

/**
 * The names of the SVG elements holding upper-case letters, which the parser of the browser gives to an SVG element
 * named alike in any case (`<clippath>` is a `clipPath`): it lower-cases every other name.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign
 */
const SVG_TAG_NAMES: ReadonlyMap<string, string> = new Map(['altGlyph', 'altGlyphDef', 'altGlyphItem', 'animateColor', 'animateMotion', 'animateTransform', 'clipPath', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence', 'foreignObject', 'glyphRef', 'linearGradient', 'radialGradient', 'textPath'].map(name => [name.toLowerCase(), name]));

/**
 * Returns the namespace an element is created in, exactly like the generated render code creates it: an `<svg>` and a
 * `<math>` element open the SVG and the MathML namespace, any other element is created in the namespace it is declared in.
 *
 * @param tagName - Tag name of the element.
 * @param namespace - The namespace the element is declared in.
 * @returns The namespace of the element.
 */
export function getElementNamespace(tagName: string, namespace: ElementNamespace): ElementNamespace {
  switch (tagName) {
    case 'svg':
      return 'svg';
    case 'math':
      return 'mathml';
    default:
      return namespace;
  }
}

/**
 * Returns the namespace the children of an element are created in: the one of the element, except for the children of
 * a `<foreignObject>`, which embeds HTML in an SVG.
 *
 * @param tagName - Tag name of the element.
 * @param namespace - The namespace of the element (see {@link getElementNamespace}).
 * @returns The namespace of the children of the element.
 */
export function getChildrenNamespace(tagName: string, namespace: ElementNamespace): ElementNamespace {
  switch (tagName) {
    case 'foreignObject':
      return 'html';
    default:
      return namespace;
  }
}

/**
 * Returns the name the parser of the browser gives to an element written with a tag name: the name in lower case, but
 * for the SVG elements holding upper-case letters (`clipPath`, `foreignObject`…).
 *
 * @param tagName - Tag name of the element, as written.
 * @param namespace - The namespace the element is declared in.
 * @returns The name of the element.
 */
export function readTagName(tagName: string, namespace: ElementNamespace): string {
  const name = tagName.toLowerCase();
  return getElementNamespace(name, namespace) === 'svg' ? SVG_TAG_NAMES.get(name) ?? name : name;
}
