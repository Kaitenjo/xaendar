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
 * Tells whether the static `encoding` of an `<annotation-xml>` makes it an HTML integration point.
 *
 * @param attributes - The attributes of the element.
 * @returns `true` for `text/html` and `application/xhtml+xml`, in any case.
 */
function readsHtmlEncoding(attributes: readonly AttributeNode[] | undefined): boolean {
  const encoding = attributes?.find(({ name, attribute }) => (attribute ?? name).toLowerCase() === 'encoding')?.value;
  return typeof encoding === 'string' && HTML_ENCODINGS.has(encoding.toLowerCase());
}
