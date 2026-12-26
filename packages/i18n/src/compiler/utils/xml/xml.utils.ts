import type { XmlElement } from '../../types/xml-element.type';

/**
 * How deep elements may nest: far beyond what a file of translations holds, so that a hostile one cannot exhaust the stack
 * of whatever walks the tree.
 */
const MAX_DEPTH = 64;

/**
 * The predefined entities of XML, by name.
 */
const ENTITIES: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: '\'' };

/**
 * A reference to an entity or to a character in a text: `&lt;`, `&#60;`, `&#x3C;`, or an ampersand that starts none.
 */
const REFERENCE = /&(?:(#x[0-9A-Fa-f]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);)?/g;

/**
 * A character of the whitespace XML separates the parts of a tag with.
 */
const SPACE = /[ \t\n]/;

/**
 * A character XML 1.0 allows nowhere in a document, not even written as it is (see {@link isXmlCharacter}): a control
 * character, such as the escape a terminal reads a command after, a lone surrogate, `U+FFFE` or `U+FFFF`.
 */
const FORBIDDEN = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/u;

/**
 * What a name of an element or an attribute may be: a letter, `_` or `:` then those and digits, `-`, `.` and the characters
 * above ASCII, which the names of other alphabets are made of.
 */
const NAME = /^[A-Za-z_:\u0080-\uFFFF][A-Za-z0-9_:.\u0080-\uFFFF-]*$/;

/**
 * Tells whether a code point is a character XML 1.0 allows in a document.
 *
 * @param codePoint - The code point.
 * @returns `true` for a tab, a line break, a carriage return and the characters from the space but the surrogates, `U+FFFE`
 *   and `U+FFFF`.
 */
export function isXmlCharacter(codePoint: number): boolean {
  return codePoint === 0x9 || codePoint === 0xA || codePoint === 0xD || (codePoint >= 0x20 && codePoint <= 0xD7FF) || (codePoint >= 0xE000 && codePoint <= 0xFFFD) || (codePoint >= 0x10000 && codePoint <= 0x10FFFF);
}

/**
 * Writes a text as the content of an element: `&`, `<` and `>` as entities, a carriage return as a reference (a parser
 * reads a bare one as a line break), and a character XML cannot hold as `<cp hex="…"/>`, the code point XLIFF 2.0 writes it
 * with, or, when the element takes no `cp`, as the replacement character.
 *
 * @param text - The text.
 * @param codes - Whether the element may hold `<cp/>`.
 * @returns The text, escaped.
 */
export function escapeXmlText(text: string, codes: boolean): string {
  let escaped = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0)!;
    if (character === '&') {
      escaped += '&amp;';
    } else if (character === '<') {
      escaped += '&lt;';
    } else if (character === '>') {
      escaped += '&gt;';
    } else if (character === '\r') {
      escaped += '&#13;';
    } else if (isXmlCharacter(codePoint)) {
      escaped += character;
    } else {
      escaped += codes ? `<cp hex="${codePoint.toString(16).toUpperCase().padStart(4, '0')}"/>` : '\uFFFD';
    }
  }

  return escaped;
}

/**
 * Writes a text as the value of an attribute, between double quotes: the characters of the text a parser would change
 * (`&`, `<`, `"`, the tab and the line breaks, which it reads as spaces) as references, and a character XML cannot hold as
 * the replacement character.
 *
 * @param text - The text.
 * @returns The text, escaped.
 */
export function escapeXmlAttribute(text: string): string {
  let escaped = '';
  for (const character of text) {
    const codePoint = character.codePointAt(0)!;
    if (character === '&') {
      escaped += '&amp;';
    } else if (character === '<') {
      escaped += '&lt;';
    } else if (character === '"') {
      escaped += '&quot;';
    } else if (character === '\t' || character === '\n' || character === '\r') {
      escaped += `&#${codePoint};`;
    } else {
      escaped += isXmlCharacter(codePoint) ? character : '\uFFFD';
    }
  }

  return escaped;
}

/**
 * The element being read: what the parser holds of it until its end tag.
 */
type OpenElement = {
  readonly name: string;
  readonly attributes: Record<string, string>;
  readonly children: (XmlElement | string)[];
};

/**
 * Reads an XML document, the files the tools of translation write, safely: a document type declaration (`<!DOCTYPE`), which
 * is where entities and external files are declared, is refused, so no entity but the five of XML and the references to
 * characters is ever expanded and nothing is ever read from elsewhere than the text; a character XML forbids is refused;
 * nesting is limited, and the parsing is
 * iterative. Comments and processing instructions (the `<?xml?>` declaration) are skipped, the sections CDATA are text, and
 * the line breaks are read as `\n`, as XML says. The namespaces are not resolved: a name is read as written.
 *
 * @example
 * parseXml('<a x="1">b &amp; <c/></a>');
 * // { name: 'a', attributes: { x: '1' }, children: ['b & ', { name: 'c', attributes: {}, children: [] }] }
 *
 * @param source - The document.
 * @returns The root element.
 * @throws An `Error` with the line and the column when the document is not well formed, holds a document type declaration
 *   or entities other than the predefined ones, or nests elements too deep.
 */
export function parseXml(source: string): XmlElement {
  const xml = (source.startsWith('\uFEFF') ? source.slice(1) : source).replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  const stack = new Array<OpenElement>();
  let root: XmlElement | undefined;
  let index = 0;

  const fail = (at: number, detail: string): never => {
    const before = xml.slice(0, at);
    const line = before.split('\n').length;
    throw new Error(`Invalid XML at line ${line}, column ${at - before.lastIndexOf('\n')}: ${detail}`);
  };
  const decode = (raw: string, at: number): string => raw.replace(REFERENCE, (match, reference: string | undefined) => {
    if (reference === undefined) {
      return fail(at, 'a "&" starts no reference: write "&amp;" for an ampersand');
    }

    if (!reference.startsWith('#')) {
      return Object.hasOwn(ENTITIES, reference) ? ENTITIES[reference] : fail(at, `the entity "&${reference};" is not defined: XML has "&lt;", "&gt;", "&amp;", "&quot;" and "&apos;", and a document type declaration, which would declare others, is refused`);
    }

    const codePoint = reference.startsWith('#x') ? Number.parseInt(reference.slice(2), 16) : Number.parseInt(reference.slice(1), 10);
    return isXmlCharacter(codePoint) ? String.fromCodePoint(codePoint) : fail(at, `"&${reference};" is not a character XML allows`);
  });
  const addText = (text: string, at: number): void => {
    if (!stack.length) {
      return text.split('').every(character => SPACE.test(character)) ? undefined : fail(at, 'text outside of the root element');
    }

    stack.at(-1)!.children.push(text);
  };

  const forbidden = xml.search(FORBIDDEN);
  if (forbidden !== -1) {
    fail(forbidden, `U+${xml.charCodeAt(forbidden).toString(16).toUpperCase().padStart(4, '0')} is not a character XML allows`);
  }

  while (index < xml.length) {
    if (xml[index] !== '<') {
      const end = xml.indexOf('<', index);
      const stop = end === -1 ? xml.length : end;
      const raw = xml.slice(index, stop);
      addText(raw.includes('&') ? decode(raw, index) : raw, index);
      index = stop;
    } else if (xml.startsWith('<!--', index)) {
      const end = xml.indexOf('-->', index + 4);
      index = end === -1 ? fail(index, 'a comment is never closed: end it with "-->"') : end + 3;
    } else if (xml.startsWith('<![CDATA[', index)) {
      const end = xml.indexOf(']]>', index + 9);
      if (end === -1) {
        fail(index, 'a CDATA section is never closed: end it with "]]>"');
      }

      if (stack.length) {
        stack.at(-1)!.children.push(xml.slice(index + 9, end));
      } else {
        fail(index, 'a CDATA section outside of the root element');
      }

      index = end + 3;
    } else if (xml.startsWith('<?', index)) {
      const end = xml.indexOf('?>', index + 2);
      index = end === -1 ? fail(index, 'a processing instruction is never closed: end it with "?>"') : end + 2;
    } else if (xml.startsWith('<!', index)) {
      fail(index, 'a document type declaration or an entity declaration is not allowed: it could expand entities or read other files, and XLIFF 2.0 needs none');
    } else if (xml[index + 1] === '/') {
      const end = xml.indexOf('>', index);
      const name = end === -1 ? '' : xml.slice(index + 2, end).split('').filter(character => !SPACE.test(character)).join('');
      const open = stack.pop();
      if (end === -1 || !open || open.name !== name) {
        fail(index, open ? `the end tag "</${name}>" does not close "<${open.name}>"` : `the end tag "</${name}>" closes no element`);
      }

      const element: XmlElement = open!;
      if (stack.length) {
        stack.at(-1)!.children.push(element);
      } else {
        root = element;
      }

      index = end + 1;
    } else {
      const start = index;
      index++;
      const nameStart = index;
      while (index < xml.length && !SPACE.test(xml[index]) && xml[index] !== '>' && xml[index] !== '/') {
        index++;
      }

      const name = xml.slice(nameStart, index);
      if (!NAME.test(name)) {
        fail(start, name ? `"${name}" is not a name of an element` : 'a "<" starts no element: write "&lt;" for it');
      }

      if (root) {
        fail(start, 'a second root element: a document has one');
      }

      const attributes: Record<string, string> = {};
      let empty: boolean;
      while (true) {
        while (index < xml.length && SPACE.test(xml[index])) {
          index++;
        }

        if (index >= xml.length) {
          fail(start, `the tag "<${name}" is never closed: end it with ">"`);
        }

        if (xml[index] === '>' || xml.startsWith('/>', index)) {
          empty = xml[index] === '/';
          index += empty ? 2 : 1;
          break;
        }

        const attributeStart = index;
        while (index < xml.length && !SPACE.test(xml[index]) && xml[index] !== '=' && xml[index] !== '>' && xml[index] !== '/') {
          index++;
        }

        const attribute = xml.slice(attributeStart, index);
        if (!NAME.test(attribute)) {
          fail(attributeStart, `"${attribute}" is not a name of an attribute of <${name}>`);
        }

        if (Object.hasOwn(attributes, attribute)) {
          fail(attributeStart, `the attribute "${attribute}" of <${name}> is written twice`);
        }

        while (index < xml.length && SPACE.test(xml[index])) {
          index++;
        }

        if (xml[index] !== '=') {
          fail(index, `the attribute "${attribute}" of <${name}> has no value: write ${attribute}="value"`);
        }

        index++;
        while (index < xml.length && SPACE.test(xml[index])) {
          index++;
        }

        const quote = xml[index];
        const end = quote === '"' || quote === '\'' ? xml.indexOf(quote, index + 1) : -1;
        if (end === -1) {
          fail(index, `the value of the attribute "${attribute}" of <${name}> is not between quotes: write ${attribute}="value"`);
        }

        const raw = xml.slice(index + 1, end);
        if (raw.includes('<')) {
          fail(index, `the value of the attribute "${attribute}" holds a "<": write "&lt;" for it`);
        }

        // An attribute value reads each tab and line break as a space (a reference to them is read as they are)
        attributes[attribute] = decode(raw.replaceAll('\t', ' ').replaceAll('\n', ' '), index);
        index = end + 1;
      }

      const element: OpenElement = { name, attributes, children: [] };
      if (empty) {
        if (stack.length) {
          stack.at(-1)!.children.push(element);
        } else {
          root = element;
        }
      } else {
        if (stack.length >= MAX_DEPTH) {
          fail(start, `elements nest deeper than ${MAX_DEPTH} levels`);
        }

        stack.push(element);
      }
    }
  }

  if (stack.length) {
    fail(xml.length, `the element "<${stack.at(-1)!.name}>" is never closed`);
  }

  return root ?? fail(xml.length, 'the document holds no element');
}
