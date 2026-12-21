import { isNotBlank, trimAsciiWhitespace } from '../../../lexer/utils/chars/chars.utils';
import type { Span } from '../../../types/span.type';
import type { I18nMarker } from '../../types/i18n-marker.type';
import type { ASTNode } from '../../types/ast.type';
import { ASTNodeType } from '../../types/node.enum';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';
import type { ElementNode } from '../../types/nodes/element-node.type';
import { isStructuralElement } from '../scope-declarations/scope-declarations.utils';
import { readAttributeName } from '../unique-attributes/unique-attributes.utils';

/**
 * The prefix of the attribute marking the message an attribute of the element is: `i18n.title`.
 */
const ATTRIBUTE_PREFIX = 'i18n.';

/**
 * The characters of the id of a message, the text after the last `@@` of the value of an `i18n` attribute: it is the key
 * of the message in the catalogs, and the name of the entry of the translation tools.
 */
const ID = /^[A-Za-z0-9_.:-]+$/;

/**
 * The markers an element writes (see {@link takeI18n}).
 */
export type TakenI18n = {
  /**
   * The marker of the content of the element, `undefined` without an `i18n` attribute.
   */
  i18n?: ElementNode['i18n'];
  /**
   * The markers of the attributes of the element, `undefined` without an `i18n.<attribute>` attribute.
   */
  i18nAttributes?: ElementNode['i18nAttributes'];
};

/**
 * Parses the value of an `i18n` or `i18n.<attribute>` attribute: `meaning|description@@id`, each part optional. The text
 * after the last `@@` is the id; before it, the text before the first `|` is the meaning and the rest the description,
 * or all of it the description when it has no `|`. The parts are trimmed of the ASCII whitespace laying out the
 * template, an empty one is not written.
 *
 * @param value - The value of the attribute, `''` for an attribute written without value.
 * @param span - The span of the attribute.
 * @returns The marker.
 * @throws If the id holds a character other than letters, digits and `_`, `.`, `:` or `-`.
 */
export function parseI18nValue(value: string, span: Span): I18nMarker {
  const at = value.lastIndexOf('@@');
  const head = at === -1 ? value : value.slice(0, at);
  const id = at === -1 ? '' : trimAsciiWhitespace(value.slice(at + 2));
  if (id && !ID.test(id)) {
    throw new Error(`"${id}" is not a valid id of a message: write the id after @@ with letters, digits and _ . : - only, e.g. i18n="Greeting of the home page@@home.greeting"`, { cause: span });
  }

  const bar = head.indexOf('|');
  const meaning = bar === -1 ? '' : trimAsciiWhitespace(head.slice(0, bar));
  const description = trimAsciiWhitespace(bar === -1 ? head : head.slice(bar + 1));
  return {
    ...(meaning && { meaning }),
    ...(description && { description }),
    ...(id && { id }),
    span
  };
}

/**
 * Takes the `i18n` and `i18n.<attribute>` attributes of an element out of its attributes (see `ElementNode.i18n`): they
 * mark the message the content of the element, or one of its attributes, is, and are not attributes of the DOM, so no
 * later stage sees them. The names are read in lower case (the case is checked by `assertAttributeCase`), `i18n` is
 * reserved on every element, a component included.
 *
 * @param tagName - The tag name of the element.
 * @param attributes - The attributes of the element, the markers removed.
 * @param conditionalBindings - The conditional bindings of the element, whose branches cannot write a marker.
 * @returns The markers of the element.
 * @throws If a marker is written by a branch, on a `<template>`, twice, bound, or names no attribute, an attribute that is
 *   not written statically with a value, or its id is not valid (see {@link parseI18nValue}).
 */
export function takeI18n(tagName: string, attributes: AttributeNode[], conditionalBindings: ConditionalBindingNode[]): TakenI18n {
  assertNoBranchI18n(tagName, conditionalBindings);
  const markers = attributes.filter(isI18nAttribute);
  if (!markers.length) {
    return {};
  }

  if (tagName === 'template') {
    throw new Error('A <template> cannot be marked with i18n: a message is the content of an element, or one of its static attributes. Mark the elements inside the template, e.g. <h1 i18n>…</h1>', { cause: markers[0].span });
  }

  // Taken out first: the attribute a marker names is among the others
  for (let i = 0; i < markers.length; i++) {
    attributes.splice(attributes.indexOf(markers[i]), 1);
  }

  let i18n: ElementNode['i18n'];
  const i18nAttributes: NonNullable<ElementNode['i18nAttributes']> = [];
  const marked = new Set<string>();
  for (let i = 0; i < markers.length; i++) {
    const { name, value, span } = markers[i];
    const attribute = name.slice(ATTRIBUTE_PREFIX.length);
    if (typeof value !== 'string') {
      throw new Error(`${name} on <${tagName}> must be static, e.g. ${name}="description@@id": the message is the text of the template, a bound value is not known when it is compiled`, { cause: span });
    }

    if (!name.toLowerCase().startsWith(ATTRIBUTE_PREFIX)) {
      if (i18n) {
        throw new Error(`Attribute "i18n" is written more than once on <${tagName}>`, { cause: span });
      }

      i18n = parseI18nValue(value, span);
    } else {
      const key = readAttributeName(attribute);
      if (!attribute) {
        throw new Error(`${name} names no attribute: write i18n. followed by the name of the attribute holding the message, e.g. <${tagName} i18n.title="description" title="Close">`, { cause: span });
      }

      if (marked.has(key)) {
        throw new Error(`Attribute "${name}" is written more than once on <${tagName}>`, { cause: span });
      }

      marked.add(key);
      assertMarkedAttribute(tagName, name, key, attributes, span);
      i18nAttributes.push({ ...parseI18nValue(value, span), attribute });
    }
  }

  return {
    ...(i18n && { i18n }),
    ...(i18nAttributes.length && { i18nAttributes })
  };
}

/**
 * Ensures the attribute an `i18n.<attribute>` attribute marks is written on the element, statically and with a value: its
 * value is the message.
 *
 * @param tagName - The tag name of the element.
 * @param name - The name of the marker, as written.
 * @param key - The name of the attribute it marks, as the parser of the browser reads it (see `readAttributeName`).
 * @param attributes - The attributes of the element, the markers removed.
 * @param span - The span of the marker.
 * @throws If the element writes no such attribute, or it is bound or written without a value.
 */
function assertMarkedAttribute(tagName: string, name: string, key: string, attributes: readonly AttributeNode[], span: Span): void {
  const written = attributes.filter(({ name, attribute }) => readAttributeName(attribute ?? name) === key);
  if (written.some(({ value, bare }) => typeof value === 'string' && !bare)) {
    return;
  }

  const attribute = name.slice(ATTRIBUTE_PREFIX.length);
  if (!written.length) {
    throw new Error(`${name} marks the attribute ${attribute}, which <${tagName}> does not write: add a static ${attribute}="…", the text of the message, e.g. <${tagName} ${name} ${attribute}="Close">`, { cause: span });
  }

  const [{ value }] = written;
  throw new Error(`${name} marks the attribute ${attribute} of <${tagName}>, whose ${typeof value === 'string' ? 'value is missing' : 'value is bound to an expression'}: the message is the static text of the attribute, e.g. ${attribute}="Close"`, { cause: span });
}

/**
 * Ensures no branch of the conditional bindings of an element writes a marker, nested branches included: the message is
 * the content of the element, or one of its attributes, whatever branch applies.
 *
 * @param tagName - The tag name of the element.
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @throws If a branch writes `i18n` or `i18n.<attribute>`.
 */
function assertNoBranchI18n(tagName: string, conditionalBindings: ConditionalBindingNode[]): void {
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      const branch = branches[j];
      const marker = branch.attributes.find(isI18nAttribute);
      if (marker) {
        throw new Error(`${marker.name} of <${tagName}> cannot be written by a branch: a message is written as a static attribute of the element, e.g. <${tagName} ${marker.name}="description">`, { cause: marker.span });
      }

      assertNoBranchI18n(tagName, branch.conditionalBindings);
    }
  }
}

/**
 * Tells whether an attribute is a marker, `i18n` or `i18n.<attribute>`, whose names are read in lower case.
 *
 * @param attribute - The attribute.
 * @returns `true` for a marker, in any case.
 */
function isI18nAttribute({ name }: AttributeNode): boolean {
  const lower = name.toLowerCase();
  return lower === 'i18n' || lower.startsWith(ATTRIBUTE_PREFIX);
}

/**
 * Ensures the content of an element marked with `i18n` is a message: text, interpolations and elements, holding at
 * least a text with a character other than whitespace, the elements nested in it (their own content included)
 * unmarked and rendered whatever the values.
 *
 * @param tagName - The tag name of the element.
 * @param children - The nodes of its content.
 * @param marker - The marker of the element.
 * @throws If the content holds a block, a `@let`, a `@render` or a `<template>`, an element marked with `i18n`,
 *   `i18n.<attribute>` or applying a structural directive, or no text.
 */
export function assertI18nMessage(tagName: string, children: readonly ASTNode[], marker: I18nMarker): void {
  assertMessageNodes(tagName, children);
  if (!holdsText(children)) {
    throw new Error(`<${tagName}> is marked with i18n but holds no text: a message is a text, which interpolations and elements may be written in, e.g. <${tagName} i18n>Hello, { name() }!</${tagName}>`, { cause: marker.span });
  }
}

/**
 * Ensures the nodes of a message, and the ones of the elements nested in it, are allowed in one (see
 * {@link assertI18nMessage}).
 *
 * @param tagName - The tag name of the element marked.
 * @param nodes - The nodes of the message, or of an element nested in it.
 * @throws If a node is not a text, an interpolation or an element, or is an element marked or applying a structural
 *   directive.
 */
function assertMessageNodes(tagName: string, nodes: readonly ASTNode[]): void {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    switch (node.type) {
      case ASTNodeType.Text:
      case ASTNodeType.Interpolation:
        break;

      case ASTNodeType.Element: {
        const marker = node.i18n ?? node.i18nAttributes?.[0];
        if (marker) {
          throw new Error(`<${node.tagName}> cannot be marked with i18n inside the message of <${tagName}>: the message holds it, which a translation moves as it is. Mark the elements apart, or the one holding them only`, { cause: marker.span });
        }

        if (isStructuralElement(node)) {
          throw new Error(`<${node.tagName}> cannot apply a structural directive inside the message of <${tagName}>: the message holds its content in every translation. Mark the content of each branch apart`, { cause: node.nameSpan });
        }

        assertMessageNodes(tagName, node.children);
        break;
      }

      default:
        throw new Error(`A message holds only text, interpolations and elements: a block, a @let, a @render or a <template> cannot be written inside <${tagName}>, marked with i18n. Mark the content of each branch apart, e.g. @if (done()) { <span i18n>Done</span> }`, { cause: node.span });
    }
  }
}

/**
 * Tells whether the nodes hold a text with a character other than ASCII whitespace, the elements among them included.
 *
 * @param nodes - The nodes of a message, or of an element nested in it, all text, interpolations and elements.
 * @returns `true` when one of the texts holds content.
 */
function holdsText(nodes: readonly ASTNode[]): boolean {
  return nodes.some(node => (node.type === ASTNodeType.Text && isNotBlank(node.value)) || (node.type === ASTNodeType.Element && holdsText(node.children)));
}
