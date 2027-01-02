import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import type { MessageNode } from '../../types/message-node.type';
import type { XliffDocument } from '../../types/xliff-document.type';
import type { XliffOptions } from '../../types/xliff-options.type';
import type { XliffUnit } from '../../types/xliff-unit.type';
import type { XmlElement } from '../../types/xml-element.type';
import { fromIcuMessage, toIcuMessage } from '../icu-message/icu-message.utils';
import { parseMessage } from '../message-parser/message-parser.utils';
import { collapseMessageWhitespace, escapeMessageText } from '../message-text/message-text.utils';
import { escapeXmlAttribute, escapeXmlText, parseXml } from '../xml/xml.utils';

/**
 * The namespace of XLIFF 2.0, which the root element declares.
 */
const XLIFF_NAMESPACE = 'urn:oasis:names:tc:xliff:document:2.0';

/**
 * The `type` of a unit whose message is an ICU message with a plural or a select, written as text by the rules of ICU (see
 * `toIcuMessage`), where any other has its text and its inline codes.
 */
const ICU_UNIT_TYPE = 'xd:icu';

/**
 * The `subType` of the `<ph>` standing for an element with no content, `<1/>`, which the one of an interpolation, `{name}`,
 * is told from.
 */
const ELEMENT_SUB_TYPE = 'xd:element';

/**
 * The `type` XLIFF requires beside a `subType`: `other`, since the message does not tell what the element is.
 */
const ELEMENT_TYPE = 'other';

/**
 * What the name of a placeholder holds that its `id` in the file cannot, an `id` being an NMTOKEN of XML (`$index` is none): any
 * character but the ASCII ones every tool accepts, a `.`, which only the `id` of a copy has (see `writeCode`), and a `_` that
 * `ENCODED_CHARACTER` could take for the start of an encoded one.
 */
const UNSAFE_IN_ID = /[^\w:-]|_(?=x[0-9A-F])/gu;

/**
 * A character of a name as the `id` holds it: `_x24_` is `$`.
 */
const ENCODED_CHARACTER = /_x([0-9A-F]{1,6})_/g;

/**
 * What the notes of a unit are, by their `category`.
 */
const NOTE_CATEGORIES = ['description', 'meaning', 'location'] as const;

/**
 * Writes the messages of a catalog as an XLIFF 2.0 file, the format the tools of translation exchange.
 *
 * A message is a unit with one segment: the `<source>` is the message, the `<target>` its translation when it has one (the
 * segment is then `state="translated"`, else `initial`). A message made of text, interpolations and elements is written with
 * the inline codes of XLIFF: `{name}` is `<ph id="name" equiv="name" disp="{name}"/>`, `<1>…</1>` is `<pc id="1">…</pc>`
 * and `<1/>` is a `<ph>` of the sub type `xd:element`; a placeholder written again in the message is a `<ph copyOf="…"/>`, and
 * a character of a name an `id` cannot hold is encoded in it, `_x24_index` for `$index`.
 * A message with a plural or a select is written as the text of an ICU message, with the apostrophes ICU asks for and the tools
 * expect (`l''uso`, `'{'`), XML-escaped, and its unit is of the type `xd:icu`.
 * Given the `placeholders` of the message, what the codes show (`disp`, `dispStart`, `dispEnd`) is the expression and the tag
 * of the template, `{formatDate(day)}` and `<a>`; a message written as text lists them in a note of category `placeholders`. The meaning, the description and the places of a
 * message are the notes of its unit. `fromXliff` reads it all back: the file round-trips every message, escapes included.
 *
 * @example
 * toXliff([{ id: 'hello', source: 'Hello, {name}!', target: 'Ciao, {name}!', description: 'Greeting' }], { sourceLocale: 'en', targetLocale: 'it' });
 * // <unit id="hello"><notes><note category="description">Greeting</note></notes><segment state="translated">
 * //   <source xml:space="preserve">Hello, <ph id="name" equiv="name" disp="{name}"/>!</source> …
 *
 * @param units - The messages.
 * @param options - The languages of the file.
 * @returns The file, ending with a line break.
 * @throws A `MessageSyntaxError` when a message of text, interpolations and elements (the `source` of the unit tells it) is not
 *   written in the format of the catalogs, an `Error` when its target holds a plural or a select its source has not.
 */
export function toXliff(units: readonly XliffUnit[], options: XliffOptions): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<xliff xmlns="${XLIFF_NAMESPACE}" version="2.0" srcLang="${escapeXmlAttribute(options.sourceLocale)}" trgLang="${escapeXmlAttribute(options.targetLocale)}">`,
    `  <file id="f1"${options.original === undefined ? '' : ` original="${escapeXmlAttribute(options.original)}"`}>`
  ];
  for (let i = 0; i < units.length; i++) {
    lines.push(...writeUnit(units[i]));
  }

  lines.push('  </file>', '</xliff>', '');
  return lines.join('\n');
}

/**
 * Reads an XLIFF 2.0 file: the messages with their translations, back in the format of the catalogs, whoever wrote it (this
 * module or a tool of translation). A unit of type `xd:icu` gives the message its ICU text says (see `fromIcuMessage`); any
 * other gives its text, with the characters the catalogs escape escaped, and its inline codes as placeholders: a `<ph>` as
 * `{id}` (or `<id/>` of the sub type `xd:element`), a `<pc>` as `<id>…</id>`, and so the `<sc>` and the `<ec>` a tool splits it
 * in, a `<cp hex>` as its character, a `<mrk>` as its content. The id is the `copyOf` of a copy, and the characters `toXliff`
 * encodes in it are read back. A unit split in segments gives them one after the other with the ignorables between them, the
 * targets in their `order`, its target only when every segment has one. The elements of the other modules (matches, glossary…)
 * and the notes of other categories are skipped.
 *
 * The file is read as XML safely: a document type declaration is refused, so no entity is declared or expanded and nothing is
 * read but the text (see `parseXml`).
 *
 * @param xml - The file.
 * @returns The languages and the messages, with what is wrong with each unit that cannot be read: one without an `id` or a
 *   source, or holding an inline element that has no place in a message.
 * @throws An `Error` naming what is wrong and where when the file is not well formed XML, is not XLIFF 2.0 (a file of 1.2 is
 *   told so) or has no `srcLang`.
 */
export function fromXliff(xml: string): XliffDocument {
  const root = parseXml(xml);
  if (root.name !== 'xliff') {
    throw new Error(`Not an XLIFF file: the root element is <${root.name}>, not <xliff>`);
  }

  const version = root.attributes.version;
  if (version === undefined || !version.startsWith('2.')) {
    throw new Error(`Not an XLIFF 2.0 file: its version is ${version === undefined ? 'missing' : `"${version}"`}. Export the file as XLIFF 2.0 (<xliff version="2.0" srcLang="en" trgLang="it">)`);
  }

  const sourceLocale = root.attributes.srcLang;
  if (!sourceLocale) {
    throw new Error('The XLIFF file has no srcLang: <xliff version="2.0" srcLang="en" trgLang="it">');
  }

  const elements = collectUnits(root);
  const units = new Array<XliffUnit>();
  const problems = new Array<string>();
  for (let i = 0; i < elements.length; i++) {
    try {
      units.push(readUnit(elements[i]));
    } catch (error) {
      problems.push((error as Error).message);
    }
  }

  return { sourceLocale, targetLocale: root.attributes.trgLang, units, problems };
}

/**
 * Writes a unit, indented.
 *
 * @param unit - The message.
 * @returns Its lines.
 */
function writeUnit({ id, source, target, meaning, description, locations = [], placeholders = [] }: XliffUnit): string[] {
  const raw = isIcuText(source);
  const lines = [`    <unit id="${escapeXmlAttribute(id)}"${raw ? ` type="${ICU_UNIT_TYPE}"` : ''}>`];
  const notes = [
    ...(description === undefined ? [] : [['description', description]]),
    ...(meaning === undefined ? [] : [['meaning', meaning]]),
    ...(raw && placeholders.length ? [['placeholders', placeholders.map(describePlaceholder).join('\n')]] : []),
    ...locations.map(location => ['location', location])
  ];
  if (notes.length) {
    lines.push('      <notes>', ...notes.map(([category, text]) => `        <note category="${category}">${escapeXmlText(text, false)}</note>`), '      </notes>');
  }

  const shown = new Map(placeholders.map(placeholder => [placeholder.name, showPlaceholder(placeholder)]));
  const translated = target !== undefined && target !== '';
  lines.push(`      <segment state="${translated ? 'translated' : 'initial'}">`, `        <source xml:space="preserve">${writeContent(id, source, raw, shown)}</source>`);
  if (translated) {
    lines.push(`        <target xml:space="preserve">${writeContent(id, target, raw, shown)}</target>`);
  }

  lines.push('      </segment>', '    </unit>');
  return lines;
}

/**
 * Writes what a placeholder stands for, as the tools of translation show it: the expression on one line, or the name of the
 * tag.
 *
 * @param placeholder - The placeholder.
 * @returns The expression or the tag.
 */
function showPlaceholder(placeholder: I18nPlaceholder): string {
  return placeholder.kind === 'element' ? placeholder.tag : collapseMessageWhitespace(placeholder.expression);
}

/**
 * Writes what a placeholder of an ICU message stands for, `{day}: formatDate(day)` or `<e1>: <a>`, the element named as
 * `toIcuMessage` does.
 *
 * @param placeholder - The placeholder.
 * @returns The line of the note of the unit.
 */
function describePlaceholder(placeholder: I18nPlaceholder): string {
  const shown = showPlaceholder(placeholder);
  return placeholder.kind === 'element' ? `<e${placeholder.name}>: <${shown}>` : `{${placeholder.name}}: ${shown}`;
}

/**
 * Tells whether a message is written as text in the file: it holds a plural or a select, or is not in the format of the
 * catalogs, which its inline codes could not tell.
 *
 * @param text - The source of a unit.
 * @returns `true` for a message the file holds as an ICU message.
 */
function isIcuText(text: string): boolean {
  try {
    return parseMessage(text).some(node => node.kind === 'plural' || node.kind === 'select');
  } catch {
    return true;
  }
}

/**
 * Writes the content of a `<source>` or a `<target>`.
 *
 * @param id - The id of the unit, which the errors name.
 * @param text - The message.
 * @param raw - Whether the unit holds its messages as ICU messages.
 * @param shown - What each placeholder stands for, by name.
 * @returns The content, escaped.
 */
function writeContent(id: string, text: string, raw: boolean, shown: ReadonlyMap<string, string>): string {
  return raw ? escapeXmlText(toIcuMessage(text), true) : writeNodes(id, parseMessage(text, id), new Map(), shown);
}

/**
 * Writes the nodes of a message as the inline codes of XLIFF.
 *
 * @param id - The id of the unit, which the errors name.
 * @param nodes - The nodes.
 * @param written - How many times each placeholder was written so far, shared by the whole content.
 * @param shown - What each placeholder stands for, by name: the name itself is shown for one that is not there.
 * @returns The content, escaped.
 */
function writeNodes(id: string, nodes: readonly MessageNode[], written: Map<string, number>, shown: ReadonlyMap<string, string>): string {
  let content = '';
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.kind === 'text') {
      content += escapeXmlText(node.value, true);
      continue;
    }

    if (node.kind !== 'argument' && node.kind !== 'element') {
      throw new Error(`The target of "${id}" holds a ${node.kind} its source has not: a translation keeps the form of its message`);
    }

    const name = shown.get(node.name) ?? node.name;
    if (node.kind === 'argument') {
      content += `<ph${writeCode(node.name, written)} equiv="${escapeXmlAttribute(node.name)}" disp="${escapeXmlAttribute(`{${name}}`)}"/>`;
    } else if (node.empty) {
      content += `<ph${writeCode(node.name, written)} equiv="${escapeXmlAttribute(node.name)}" disp="${escapeXmlAttribute(`<${name}/>`)}" type="${ELEMENT_TYPE}" subType="${ELEMENT_SUB_TYPE}"/>`;
    } else {
      content += `<pc${writeCode(node.name, written)} dispStart="${escapeXmlAttribute(`<${name}>`)}" dispEnd="${escapeXmlAttribute(`</${name}>`)}">${writeNodes(id, node.children, written, shown)}</pc>`;
    }
  }

  return content;
}

/**
 * Writes the `id` of an inline code, and its `copyOf` when the message wrote the placeholder before: the id is then made
 * unique, as XLIFF requires: no other one has a `.`.
 *
 * @param name - The name of the placeholder.
 * @param written - How many times each placeholder was written so far.
 * @returns The attributes.
 */
function writeCode(name: string, written: Map<string, number>): string {
  const count = (written.get(name) ?? 0) + 1;
  written.set(name, count);
  const id = encodeName(name);
  return count === 1 ? ` id="${id}"` : ` id="${id}.copy${count}" copyOf="${id}"`;
}

/**
 * Writes the name of a placeholder as an `id`, which `decodeName` reads back whatever else a tool keeps of the code.
 *
 * @param name - The name of the placeholder.
 * @returns The name, the characters an `id` cannot hold encoded.
 */
function encodeName(name: string): string {
  return name.replace(UNSAFE_IN_ID, character => `_x${character.codePointAt(0)!.toString(16).toUpperCase()}_`);
}

/**
 * Reads the name of a placeholder from the `id` of its inline code.
 *
 * @param id - The `id`, written by `encodeName` or by a tool.
 * @returns The name of the placeholder.
 */
function decodeName(id: string): string {
  return id.replace(ENCODED_CHARACTER, (code, hex: string) => {
    const codePoint = Number.parseInt(hex, 16);
    return codePoint > 0x10FFFF ? code : String.fromCodePoint(codePoint);
  });
}

/**
 * Finds the units of a file, in the order they are written, whatever the `<file>` and the `<group>` that hold them.
 *
 * @param element - The `<xliff>` element, a `<file>` or a `<group>`.
 * @param units - The units found so far.
 * @returns The `<unit>` elements.
 */
function collectUnits(element: XmlElement, units: XmlElement[] = []): XmlElement[] {
  const children = childElements(element);
  for (let i = 0; i < children.length; i++) {
    if (children[i].name === 'unit') {
      units.push(children[i]);
    } else if (children[i].name === 'file' || children[i].name === 'group') {
      collectUnits(children[i], units);
    }
  }

  return units;
}

/**
 * Reads a unit.
 *
 * @param unit - The `<unit>` element.
 * @returns The message.
 * @throws If it has no id or no source, or holds an inline element a message has no place for.
 */
function readUnit(unit: XmlElement): XliffUnit {
  const id = unit.attributes.id;
  if (!id) {
    throw new Error('A <unit> of the XLIFF file has no id: <unit id="home.title">');
  }

  const raw = unit.attributes.type === ICU_UNIT_TYPE;
  const parts = childElements(unit).filter(({ name }) => name === 'segment' || name === 'ignorable');
  const segments = parts.filter(({ name }) => name === 'segment');
  if (!segments.length || segments.some(segment => !findChild(segment, 'source'))) {
    throw new Error(`The unit "${id}" of the XLIFF file has no <source>: <segment><source>Hello</source></segment>`);
  }

  const join = (contents: readonly XmlElement[]): string => {
    const names = collectStartCodes(contents);
    const text = contents.map(content => readContent(id, content, raw, names)).join('');
    return raw ? fromIcuMessage(text) : text;
  };
  const read: { id: string, source: string, target?: string, meaning?: string, description?: string, locations?: string[] } = {
    id,
    source: join(parts.flatMap(part => findChild(part, 'source') ?? []))
  };
  if (segments.every(segment => findChild(segment, 'target'))) {
    read.target = join(orderTargets(parts));
  }

  const locations = new Array<string>();
  const notes = childElements(unit).filter(({ name }) => name === 'notes').flatMap(childElements).filter(({ name }) => name === 'note');
  for (let i = 0; i < notes.length; i++) {
    const category = notes[i].attributes.category;
    const text = notes[i].children.filter((child): child is string => typeof child === 'string').join('');
    if (category === 'location') {
      locations.push(text);
    } else if (NOTE_CATEGORIES.includes(category as typeof NOTE_CATEGORIES[number])) {
      read[category as 'description' | 'meaning'] = text;
    }
  }

  if (locations.length) {
    read.locations = locations;
  }

  return read;
}

/**
 * Lists the targets of a unit in the order the translation reads: a target takes the place its `order` tells, counted from 1 among
 * the segments and the ignorables, the one of its part without it. An ignorable with no target (the space between two sentences)
 * is the same in the translation.
 *
 * @param parts - The segments, each with a target, and the ignorables of the unit.
 * @returns The `<target>` elements, the `<source>` for such an ignorable.
 */
function orderTargets(parts: readonly XmlElement[]): XmlElement[] {
  return parts
    .flatMap((part, i) => {
      const content = findChild(part, 'target') ?? findChild(part, 'source');
      return content ? { content, place: Number(content.attributes.order) || i + 1 } : [];
    })
    .sort((a, b) => a.place - b.place)
    .map(({ content }) => content);
}

/**
 * Collects the codes a `<sc>` starts, which the `<ec>` ending them, often in another segment, tells by their `id` only.
 *
 * @param contents - The sources or the targets of a unit.
 * @param codes - The codes found so far.
 * @returns The `id` each code has in the message, the `copyOf` of a copy, by the `id` of its `<sc>`.
 */
function collectStartCodes(contents: readonly XmlElement[], codes = new Map<string, string>()): ReadonlyMap<string, string> {
  for (let i = 0; i < contents.length; i++) {
    const { name, attributes } = contents[i];
    if (name === 'sc' && attributes.id) {
      codes.set(attributes.id, attributes.copyOf ?? attributes.id);
    }

    collectStartCodes(childElements(contents[i]), codes);
  }

  return codes;
}

/**
 * Finds the first child of an element with a name.
 *
 * @param element - The element.
 * @param name - The name.
 * @returns The child, `undefined` when it has none.
 */
function findChild(element: XmlElement, name: string): XmlElement | undefined {
  return childElements(element).find(child => child.name === name);
}

/**
 * Lists the elements an element holds.
 *
 * @param element - The element.
 * @returns Its children that are elements.
 */
function childElements(element: XmlElement): XmlElement[] {
  return element.children.filter((child): child is XmlElement => typeof child !== 'string');
}

/**
 * Reads the content of a `<source>` or a `<target>` as a message of the catalogs.
 *
 * @param id - The id of the unit, which the errors name.
 * @param element - The element.
 * @param raw - Whether the unit holds its messages as ICU messages.
 * @param startCodes - The codes the `<sc>` of the unit start (see `collectStartCodes`).
 * @returns The message, for such a unit still by the rules of ICU.
 * @throws If it holds an element a message has no place for.
 */
function readContent(id: string, element: XmlElement, raw: boolean, startCodes: ReadonlyMap<string, string>): string {
  let message = '';
  for (let i = 0; i < element.children.length; i++) {
    const child = element.children[i];
    if (typeof child === 'string') {
      message += raw ? child : escapeMessageText(child);
    } else if (child.name === 'cp') {
      const codePoint = Number.parseInt(child.attributes.hex ?? '', 16);
      if (!(codePoint >= 0 && codePoint <= 0x10FFFF)) {
        throw new Error(`A <cp> in the ${element.name} of the unit "${id}" has no valid hex: <cp hex="0001"/>`);
      }

      const character = String.fromCodePoint(codePoint);
      message += raw ? character : escapeMessageText(character);
    } else if (child.name === 'mrk') {
      message += readContent(id, child, raw, startCodes);
    } else if (child.name === 'sm' || child.name === 'em') {
      // The ends of a `<mrk>` a tool split: an annotation is no part of the message
    } else if (raw) {
      throw new Error(`The ${element.name} of the unit "${id}" holds <${child.name}>, but the message is an ICU message, which a unit of type "${ICU_UNIT_TYPE}" keeps as text: write its text only`);
    } else if (child.name === 'ec') {
      const code = startCodes.get(child.attributes.startRef);
      if (!code) {
        throw new Error(`An <ec> in the ${element.name} of the unit "${id}" ends no <sc> of the unit: <sc id="1"/>Open<ec startRef="1"/>`);
      }

      message += `</${decodeName(code)}>`;
    } else if (child.name === 'ph' || child.name === 'pc' || child.name === 'sc') {
      const code = child.attributes.copyOf ?? child.attributes.id;
      if (!code) {
        throw new Error(`A <${child.name}> in the ${element.name} of the unit "${id}" has no id: <ph id="name" equiv="name" disp="{name}"/>`);
      }

      const name = decodeName(code);
      if (child.name === 'pc') {
        message += `<${name}>${readContent(id, child, raw, startCodes)}</${name}>`;
      } else if (child.name === 'sc') {
        message += `<${name}>`;
      } else {
        message += child.attributes.subType === ELEMENT_SUB_TYPE ? `<${name}/>` : `{${name}}`;
      }
    } else {
      throw new Error(`The ${element.name} of the unit "${id}" holds <${child.name}>, which a message has no place for: only text, <ph>, <pc>, <sc>, <ec>, <cp> and <mrk>`);
    }
  }

  return message;
}
