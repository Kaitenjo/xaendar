import {
  describeUnsafeAttribute,
  describeUnsafeElementAttribute,
  holdsUrls,
  isResourceUrlAttribute,
  readAttributeName,
  trimAsciiWhitespace,
  type AttributeNode,
  type ConditionalBindingNode,
  type ExtensionElementAttributes,
  type ExtensionElementContent,
  type Span
} from '@xaendar/compiler/extension';
import { MESSAGE_ID } from '../../constants/message-id.constant';
import type { I18nAttributeMarker } from '../../types/i18n-attribute-marker.type';
import type { I18nElementData } from '../../types/i18n-element-data.type';
import type { I18nMarker } from '../../types/i18n-marker.type';
import { readTemplateLiteral } from '../template-literal/template-literal.utils';
import { assertMessageNodes, holdsText } from '../message-content/message-content.utils';

/**
 * The prefix of the attribute marking the message an attribute of the element is: `i18n.title`.
 */
const ATTRIBUTE_PREFIX = 'i18n.';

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
  if (id && !MESSAGE_ID.test(id)) {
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
 * Takes the `i18n` and `i18n.<attribute>` attributes of an element out of its attributes (the `attributes` function of
 * the extension): they mark the message the content of the element, or one of its attributes, is, and are not attributes
 * of the DOM, so no later stage sees them. The names are read in lower case (the compiler checks the case, as the
 * extension reserves the name `i18n`), `i18n` is reserved on every element, a component included.
 *
 * @param element - The start tag of the element: its attributes, the markers removed, and its conditional bindings, whose
 *   branches cannot write a marker.
 * @returns The markers of the element, `undefined` when it has none.
 * @throws If a marker is written by a branch, on a `<template>`, twice, bound, or names no attribute, an attribute that is
 *   not written with a text, or its id is not valid (see {@link parseI18nValue}).
 */
export function takeI18n({ tagName, attributes, conditionalBindings }: ExtensionElementAttributes): I18nElementData | undefined {
  assertNoBranchI18n(tagName, conditionalBindings);
  const markers = attributes.filter(isI18nAttribute);
  if (!markers.length) {
    return undefined;
  }

  if (tagName === 'template') {
    throw new Error('A <template> cannot be marked with i18n: a message is the content of an element, or one of its attributes. Mark the elements inside the template, e.g. <h1 i18n>…</h1>', { cause: markers[0].span });
  }

  // Taken out first: the attribute a marker names is among the others
  for (let i = 0; i < markers.length; i++) {
    attributes.splice(attributes.indexOf(markers[i]), 1);
  }

  let i18n: I18nMarker | undefined;
  const i18nAttributes = new Array<I18nAttributeMarker>();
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
      assertMarkedAttribute(tagName, name, key, attributes, conditionalBindings, span);
      i18nAttributes.push({ ...parseI18nValue(value, span), attribute });
    }
  }

  return {
    ...(i18n && { i18n }),
    ...(i18nAttributes.length && { i18nAttributes })
  };
}

/**
 * Ensures the attribute an `i18n.<attribute>` attribute marks is written on the element with a text, which is the message:
 * a static value, or a template literal with values (see `readTemplateLiteral`).
 *
 * @param tagName - The tag name of the element.
 * @param name - The name of the marker, as written.
 * @param key - The name of the attribute it marks, as the parser of the browser reads it (see `readAttributeName`).
 * @param attributes - The attributes of the element, the markers removed.
 * @param conditionalBindings - The conditional bindings of the element, any branch of which may apply with the attribute.
 * @param span - The span of the marker.
 * @throws If the element writes no such attribute, or it is bound to another expression or written without a value, its value
 *   is a URL made of values, whose translation the build could not check, or the browser runs or
 *   applies its value (`onclick`, `srcdoc`, the `sandbox` of an `<iframe>`).
 */
function assertMarkedAttribute(tagName: string, name: string, key: string, attributes: readonly AttributeNode[], conditionalBindings: readonly ConditionalBindingNode[], span: Span): void {
  // N.B. Deliberate: not on a custom element, where the name may be the one of an input holding a text (`on-label`)
  if (!tagName.includes('-') && (describeUnsafeAttribute(key) || isUnsafeWith(tagName, key, attributes, conditionalBindings))) {
    throw new Error(`${name} marks the attribute ${key} of <${tagName}>, which is not a text for a page to show: its translation would be code or a restriction the browser applies, which a catalog must not write. Write it in the template alone`, { cause: span });
  }

  const written = attributes.filter(({ name, attribute }) => readAttributeName(attribute ?? name) === key);
  const holdsUrl = holdsUrls(key) || isResourceUrlAttribute(tagName.toLowerCase(), key);
  if (written.some(({ value, bare }) => typeof value === 'string' ? !bare : !holdsUrl && readTemplateLiteral(value))) {
    return;
  }

  const attribute = name.slice(ATTRIBUTE_PREFIX.length);
  if (!written.length) {
    throw new Error(`${name} marks the attribute ${attribute}, which <${tagName}> does not write: add ${attribute}="…", the text of the message, e.g. <${tagName} ${name} ${attribute}="Close">`, { cause: span });
  }

  const marks = `${name} marks the attribute ${attribute} of <${tagName}>, whose value is`;
  if (typeof written[0].value === 'string') {
    throw new Error(`${marks} missing: the message is the text of the attribute, e.g. ${attribute}="Close"`, { cause: span });
  }

  throw new Error(holdsUrl
    ? `${marks} a URL bound to an expression: the build could not check the address a translation gives. Mark a static one, or choose the address in the component`
    : `${marks} an expression: write the message in it as a template literal with its words and its values, e.g. ${attribute}="{ \`Remove \${ name() }\` }", or as static text, e.g. ${attribute}="Close"`, { cause: span });
}

/**
 * Tells whether the browser runs or applies the value of an attribute of an element for one of its static attributes, or
 * one a branch of its conditional bindings writes, nested branches included: the `to` of a `<set>` one of whose branches
 * writes `attributeName="href"`.
 *
 * @param tagName - The tag name of the element.
 * @param key - The name of the attribute.
 * @param attributes - The attributes of the element, or of a branch.
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @returns `true` for such an attribute.
 */
function isUnsafeWith(tagName: string, key: string, attributes: readonly AttributeNode[], conditionalBindings: readonly ConditionalBindingNode[]): boolean {
  const read = (name: string): string | undefined => attributes.find(({ name: written, attribute = written, value }) => readAttributeName(attribute) === name.toLowerCase() && typeof value === 'string')?.value as string | undefined;
  return describeUnsafeElementAttribute(tagName, key, { getAttribute: read }) !== undefined
    || conditionalBindings.some(({ branches }) => branches.some(branch => isUnsafeWith(tagName, key, branch.attributes, branch.conditionalBindings)));
}

/**
 * Ensures no branch of the conditional bindings of an element writes a marker, nested branches included: the message is
 * the content of the element, or one of its attributes, whatever branch applies.
 *
 * @param tagName - The tag name of the element.
 * @param conditionalBindings - The conditional bindings of the element, or of a branch.
 * @throws If a branch writes `i18n` or `i18n.<attribute>`.
 */
function assertNoBranchI18n(tagName: string, conditionalBindings: readonly ConditionalBindingNode[]): void {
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
 * least a text with a character other than whitespace, the content of the elements nested in it (at any depth)
 * unmarked and the elements rendered whatever the values (the `content` function of the extension). An element with no `i18n`
 * attribute, whatever its `i18n.<attribute>` ones, holds no message in its content.
 *
 * @param element - The element: its tag name, its content, and the markers `takeI18n` took from it.
 * @throws If the content holds a block, a `@let`, a `@render` or a `<template>`, an element marked with `i18n`
 *   or applying a structural directive, or no text.
 */
export function assertI18nMessage({ tagName, children, data }: ExtensionElementContent): void {
  const marker = (data as I18nElementData).i18n;
  if (!marker) {
    return;
  }

  assertMessageNodes({ name: `<${tagName}>`, place: `<${tagName}>, marked with i18n`, advice: 'Mark the content of each branch apart, e.g. @if (done()) { <span i18n>Done</span> }' }, children);
  if (!holdsText(children)) {
    throw new Error(`<${tagName}> is marked with i18n but holds no text: a message is a text, which interpolations and elements may be written in, e.g. <${tagName} i18n>Hello, { name() }!</${tagName}>`, { cause: marker.span });
  }
}
