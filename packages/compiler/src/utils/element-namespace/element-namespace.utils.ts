import type { AttributeNode } from '../../parser/types/nodes/attribute-node.type';
import { readAttributeName } from '../../parser/utils/unique-attributes/unique-attributes.utils';
import type { ElementNamespace } from '../../types/element-namespace.type';

/**
 * The names of the SVG elements holding upper-case letters, which the parser of the browser gives to an SVG element
 * named alike in any case (`<clippath>` is a `clipPath`): it lower-cases every other name.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#parsing-main-inforeign
 */
const SVG_TAG_NAMES: ReadonlyMap<string, string> = new Map(['altGlyph', 'altGlyphDef', 'altGlyphItem', 'animateColor', 'animateMotion', 'animateTransform', 'clipPath', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feImage', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence', 'foreignObject', 'glyphRef', 'linearGradient', 'radialGradient', 'textPath'].map(name => [name.toLowerCase(), name]));

/**
 * The names of the SVG attributes holding upper-case letters, which the parser of the browser gives to an attribute of an
 * SVG element named alike in any case (`viewbox` is `viewBox`): it lower-cases every other name.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#adjust-svg-attributes
 */
const SVG_ATTRIBUTE_NAMES: ReadonlyMap<string, string> = new Map(['attributeName', 'attributeType', 'baseFrequency', 'baseProfile', 'calcMode', 'clipPathUnits', 'diffuseConstant', 'edgeMode', 'filterUnits', 'glyphRef', 'gradientTransform', 'gradientUnits', 'kernelMatrix', 'kernelUnitLength', 'keyPoints', 'keySplines', 'keyTimes', 'lengthAdjust', 'limitingConeAngle', 'markerHeight', 'markerUnits', 'markerWidth', 'maskContentUnits', 'maskUnits', 'numOctaves', 'pathLength', 'patternContentUnits', 'patternTransform', 'patternUnits', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'preserveAlpha', 'preserveAspectRatio', 'primitiveUnits', 'refX', 'refY', 'repeatCount', 'repeatDur', 'requiredExtensions', 'requiredFeatures', 'specularConstant', 'specularExponent', 'spreadMethod', 'startOffset', 'stdDeviation', 'stitchTiles', 'surfaceScale', 'systemLanguage', 'tableValues', 'targetX', 'targetY', 'textLength', 'viewBox', 'viewTarget', 'xChannelSelector', 'yChannelSelector', 'zoomAndPan'].map(name => [name.toLowerCase(), name]));

/**
 * The attributes JSX names otherwise than SVG, by the name of JSX in lower case: the presentation attributes holding a
 * hyphen, the ones of SVG 1.1 included, which it names as the properties of `style` (`strokeWidth`), `class` and `href`.
 *
 * @see https://svgwg.org/svg2-draft/styling.html#PresentationAttributes
 */
const JSX_SVG_ATTRIBUTES: ReadonlyMap<string, string> = new Map(['alignment-baseline', 'baseline-shift', 'clip-path', 'clip-rule', 'color-interpolation', 'color-interpolation-filters', 'color-profile', 'color-rendering', 'dominant-baseline', 'enable-background', 'fill-opacity', 'fill-rule', 'flood-color', 'flood-opacity', 'font-family', 'font-size', 'font-size-adjust', 'font-stretch', 'font-style', 'font-variant', 'font-weight', 'glyph-orientation-horizontal', 'glyph-orientation-vertical', 'image-rendering', 'letter-spacing', 'lighting-color', 'marker-end', 'marker-mid', 'marker-start', 'mask-type', 'paint-order', 'pointer-events', 'shape-rendering', 'stop-color', 'stop-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'text-anchor', 'text-decoration', 'text-overflow', 'text-rendering', 'transform-origin', 'unicode-bidi', 'vector-effect', 'white-space', 'word-spacing', 'writing-mode'].map((name): [string, string] => [name.replaceAll('-', ''), name]).concat([['classname', 'class'], ['xlinkhref', 'href']]));

/**
 * An `aria-*` attribute named as the property of the element (`ariaLabel`).
 */
const ARIA_PROPERTY = /^aria(?=[A-Z])/;

/**
 * The SVG elements whose children the parser of the browser creates as HTML elements: the HTML integration points of SVG.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#html-integration-point
 */
const SVG_HTML_INTEGRATION_POINTS: ReadonlySet<string> = new Set(['foreignObject', 'desc', 'title']);

/**
 * The MathML elements whose children the parser of the browser creates as HTML elements: the MathML text integration
 * points.
 *
 * N.B. The parser keeps an `<mglyph>` and an `<malignmark>` written there in MathML, which MathML Core does not define:
 * they are created as HTML elements.
 *
 * @see https://html.spec.whatwg.org/multipage/parsing.html#mathml-text-integration-point
 */
const MATHML_TEXT_INTEGRATION_POINTS: ReadonlySet<string> = new Set(['mi', 'mo', 'mn', 'ms', 'mtext']);

/**
 * The encodings making an `<annotation-xml>` an HTML integration point, compared in lower case.
 */
const HTML_ENCODINGS: ReadonlySet<string> = new Set(['text/html', 'application/xhtml+xml']);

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
 * the elements the parser of the browser reads HTML in, an SVG `<foreignObject>`, `<desc>` or `<title>`, a MathML
 * `<mi>`, `<mo>`, `<mn>`, `<ms>` or `<mtext>`, an `<annotation-xml>` whose static `encoding` is `text/html` or
 * `application/xhtml+xml`.
 *
 * @param tagName - Tag name of the element.
 * @param namespace - The namespace of the element (see {@link getElementNamespace}).
 * @param attributes - The attributes of the element, whose `encoding` an `<annotation-xml>` reads.
 * @returns The namespace of the children of the element.
 */
export function getChildrenNamespace(tagName: string, namespace: ElementNamespace, attributes?: readonly AttributeNode[]): ElementNamespace {
  switch (namespace) {
    case 'svg':
      return SVG_HTML_INTEGRATION_POINTS.has(tagName) ? 'html' : namespace;

    case 'mathml':
      return MATHML_TEXT_INTEGRATION_POINTS.has(tagName) || (tagName === 'annotation-xml' && readsHtmlEncoding(attributes)) ? 'html' : namespace;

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

/**
 * Returns the name the parser of the browser gives to an attribute written with a name on an element: the name with its
 * ASCII letters in lower case, but for the SVG attributes holding upper-case letters (`viewBox`, `gradientTransform`…)
 * and `definitionURL` of MathML. `setAttribute` gives it on an HTML element only: on any other it keeps the name as written.
 *
 * @param name - The name of the attribute, as written.
 * @param namespace - The namespace of the element (see {@link getElementNamespace}).
 * @returns The name of the attribute.
 */
export function readAttributeNameIn(name: string, namespace: ElementNamespace): string {
  const lowerCase = readAttributeName(name);
  switch (namespace) {
    case 'svg':
      return SVG_ATTRIBUTE_NAMES.get(lowerCase) ?? lowerCase;
    case 'mathml':
      return lowerCase === 'definitionurl' ? 'definitionURL' : lowerCase;
    default:
      return lowerCase;
  }
}

/**
 * Returns the attribute of an SVG element a name written as in JSX, or as a property, stands for (`strokeWidth` is
 * `stroke-width`, `ariaLabel` is `aria-label`), which no parser gives it.
 *
 * @param name - The name of the attribute, as written, in any case but for the one of an `aria-*` attribute.
 * @returns The name of the attribute, `undefined` when the name stands for none.
 */
export function findJsxSvgAttribute(name: string): string | undefined {
  return JSX_SVG_ATTRIBUTES.get(name.toLowerCase()) ?? (ARIA_PROPERTY.test(name) ? name.replace(ARIA_PROPERTY, 'aria-').toLowerCase() : undefined);
}

/**
 * Tells whether the static `encoding` of an `<annotation-xml>` makes it an HTML integration point.
 *
 * @param attributes - The attributes of the element.
 * @returns `true` for `text/html` and `application/xhtml+xml`, in any case.
 */
function readsHtmlEncoding(attributes: readonly AttributeNode[] | undefined): boolean {
  const encoding = attributes?.find(({ name, attribute }) => (attribute ?? name).toLowerCase() === 'encoding')?.value;
  return typeof encoding === 'string' && HTML_ENCODINGS.has(encoding.toLowerCase());
}
