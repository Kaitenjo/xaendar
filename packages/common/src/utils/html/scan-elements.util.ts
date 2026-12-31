/**
 * The elements whose text the HTML parser reads as text up to their end tag, never as markup: a `<script>` written in a
 * `<textarea>` is not an element. Both calls are marked pure: a bundler dropping the first one alone keeps its argument.
 */
const RAW_TEXT_ELEMENTS = /* @__PURE__ */ new Map(/* @__PURE__ */ ['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes'].map(name => [name, new RegExp(`</${name}[\\s/>]`, 'gi')]));

/**
 * The end tag of a `<noscript>`, whose text a browser running scripts reads as text.
 */
const NOSCRIPT_END = /<\/noscript[\s/>]/gi;

/**
 * The elements whose content is of SVG or MathML, where a tag ending with `/>` is a whole element, as in XML.
 */
const FOREIGN_ELEMENTS = new Set(['svg', 'math']);

/**
 * The elements of SVG whose content is HTML again.
 */
const HTML_IN_SVG_ELEMENTS = new Set(['foreignobject', 'desc']);

/**
 * What the text of an element of SVG or MathML holds that is not read as it is written: a CDATA section, a comment, and
 * a character reference, by its code or one of the names XML has.
 */
const FOREIGN_TEXT = /<!\[CDATA\[(.*?)(?:\]\]>|$)|<!--.*?(?:-->|$)|&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gis;

/**
 * The characters of the references XML names.
 */
const XML_REFERENCES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };

/**
 * The options of {@link scanElements}.
 */
export type ScanOptions = {
  /**
   * Whether the page is read as a browser running scripts parses it: the text of a `<noscript>` is then text, never
   * elements. `false` by default, the elements a browser without scripts reads too.
   */
  readonly scripting?: boolean;
};

/**
 * The characters ending the name of a tag.
 */
const NAME_END = /[\s/>]/g;

/**
 * The characters ending an unquoted attribute value.
 */
const UNQUOTED_VALUE_END = /[\s>]/g;

/**
 * The characters ending an attribute name.
 */
const ATTRIBUTE_NAME_END = /[\s/>=]/g;

/**
 * Something other than whitespace.
 */
const NOT_SPACE = /\S/g;

/**
 * The name {@link scanElements} gives the doctype of a page.
 */
const DOCTYPE = '!doctype';

/**
 * The attributes of the doctype, none.
 */
const NO_ATTRIBUTES: ReadonlyMap<string, ScannedAttribute> = new Map();

/**
 * An attribute of an element {@link scanElements} reads.
 */
export type ScannedAttribute = {
  /**
   * Its value, as written between its quotes (its character references not decoded), `''` without value.
   */
  readonly value: string;
  /**
   * The index of its name in the HTML.
   */
  readonly start: number;
  /**
   * The index after its value, or after its name without value.
   */
  readonly end: number;
};

/**
 * An element of a page, as its start tag gives it (see {@link scanElements}).
 */
export type ScannedElement = {
  /**
   * Its name, lowercase: `!doctype` for the doctype.
   */
  readonly name: string;
  /**
   * Its attributes, by their names in lowercase: the first one of a name, as the parser keeps it.
   */
  readonly attributes: ReadonlyMap<string, ScannedAttribute>;
  /**
   * The index of its start tag, its `<`.
   */
  readonly start: number;
  /**
   * The index after its start tag.
   */
  readonly end: number;
  /**
   * The index after its end tag for an element with a `text`, after its start tag for the others: the end of the page
   * for a text without end tag.
   */
  readonly close: number;
  /**
   * Its text, for an element whose text is never markup (`<script>`, `<style>`, `<textarea>`, `<title>`…): as written, or
   * in an SVG as the browser reads it, its CDATA sections and its character references decoded.
   */
  readonly text?: string;
};

/**
 * Reads the elements of a page as the HTML parser does, in order, as far as the start tags go, its doctype included
 * (named `!doctype`): comments and end tags are passed over, an attribute value may hold any character (a `>`, another
 * attribute written as text), a tag is named by its whole name (`<style-guide>` is no `<style>`), and the text of a
 * raw-text element (a `<script>`, a `<style>`, a `<textarea>`…) runs up to its end tag, or to the end of the page
 * without one, as the one of a `<noscript>` with `scripting`; a tag the page ends in is dropped. In an `<svg>` or a
 * `<math>` a raw-text element ending with `/>` has no text, and a CDATA section is text. A regular expression matching
 * the elements would take what a comment or an attribute value holds for an element, and a custom element whose name
 * starts with `style-` or `script-` for an inline one.
 *
 * @param html - The page.
 * @param options - Whether the page is read as a browser running scripts parses it.
 * @returns Its elements, with their attributes and their indexes in the page.
 */
export function scanElements(html: string, options?: ScanOptions): ScannedElement[] {
  const elements = new Array<ScannedElement>();
  // The elements open which tell whether the content is of SVG or MathML, the innermost last
  const scopes = new Array<string>();
  let index = 0;
  while ((index = html.indexOf('<', index)) !== -1) {
    const start = index;
    if (html.startsWith('<!--', index)) {
      const close = html.indexOf('-->', index + 4);
      index = close === -1 ? html.length : close + 3;
      continue;
    }

    const foreign = FOREIGN_ELEMENTS.has(scopes[scopes.length - 1]);
    if (foreign && html.startsWith('<![CDATA[', index)) {
      const close = html.indexOf(']]>', index);
      index = close === -1 ? html.length : close + 3;
      continue;
    }

    const next = html.charAt(index + 1);
    // An end tag, a doctype or a processing instruction is passed over up to its >, the doctype kept
    if (next === '/' || next === '!' || next === '?') {
      const close = html.indexOf('>', index + 2);
      if (close !== -1 && html.slice(index + 1, index + 1 + DOCTYPE.length).toLowerCase() === DOCTYPE) {
        elements.push({ name: DOCTYPE, attributes: NO_ATTRIBUTES, start, end: close + 1, close: close + 1 });
      }

      if (scopes.length && next === '/') {
        const scope = scopes.lastIndexOf(html.slice(index + 2, searchFrom(NAME_END, html, index + 2)).toLowerCase());
        scopes.length = scope === -1 ? scopes.length : scope;
      }

      index = close === -1 ? html.length : close + 1;
      continue;
    }

    // A start tag opens with a letter: any other < is text
    if (!/[a-z]/i.test(next)) {
      index++;
      continue;
    }

    const nameEnd = searchFrom(NAME_END, html, index + 1);
    const name = html.slice(index + 1, nameEnd).toLowerCase();
    const attributes = new Map<string, ScannedAttribute>();
    index = readAttributes(html, nameEnd, attributes);
    // A tag the page ends in is dropped by the parser
    if (index === -1) {
      break;
    }

    const closed = (foreign || FOREIGN_ELEMENTS.has(name)) && closesItself(html, index, attributes);
    if (!closed && (FOREIGN_ELEMENTS.has(name) || (foreign && HTML_IN_SVG_ELEMENTS.has(name)))) {
      scopes.push(name);
    }

    const endTag = name === 'noscript' && options?.scripting ? NOSCRIPT_END : RAW_TEXT_ELEMENTS.get(name);
    if (!endTag) {
      elements.push({ name, attributes, start, end: index, close: index });
      continue;
    }

    if (closed) {
      elements.push({ name, attributes, start, end: index, close: index, text: '' });
      continue;
    }

    // The end tag: `</` and the name, in any case, followed by whitespace, `/` or `>`; the end of the page without one
    const textEnd = searchFrom(endTag, html, index);
    const text = html.slice(index, textEnd);
    const close = html.indexOf('>', textEnd) + 1 || html.length;
    elements.push({ name, attributes, start, end: index, close, text: foreign ? readForeignText(text) : text });
    index = close;
  }

  return elements;
}

/**
 * Tells whether a start tag ends with `/>`, whose `/` is not the end of an attribute value without quotes.
 *
 * @param html - The page.
 * @param end - The index after the tag.
 * @param attributes - The attributes of the tag.
 * @returns `true` when the tag closes its element, in an SVG.
 */
function closesItself(html: string, end: number, attributes: ReadonlyMap<string, ScannedAttribute>): boolean {
  return html.charAt(end - 2) === '/' && !Array.from(attributes.values()).some(attribute => attribute.end === end - 1);
}

/**
 * Reads the text of an element of SVG or MathML as the browser gives it, its comments left out.
 *
 * @param text - The text, as written.
 * @returns The text.
 */
function readForeignText(text: string): string {
  return text.replace(FOREIGN_TEXT, (_, cdata?: string, hex?: string, decimal?: string, name?: string) => {
    if (hex || decimal) {
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code > 0x10FFFF ? '\uFFFD' : String.fromCodePoint(code);
    }

    return name ? XML_REFERENCES[name.toLowerCase()] : cdata ?? '';
  });
}

/**
 * Reads the attributes of a start tag up to its `>`.
 *
 * @param html - The page.
 * @param index - The index after the name of the tag.
 * @param attributes - The attributes, filled in place.
 * @returns The index after the tag, `-1` when the page ends in it.
 */
function readAttributes(html: string, index: number, attributes: Map<string, ScannedAttribute>): number {
  for (;;) {
    index = searchFrom(NOT_SPACE, html, index);
    const char = html.charAt(index);
    if (char === '>') {
      return index + 1;
    }

    if (!char) {
      return -1;
    }

    if (char === '/') {
      index++;
      continue;
    }

    // An attribute name may start with =, which the parser keeps in it
    const start = index;
    const nameEnd = searchFrom(ATTRIBUTE_NAME_END, html, index + 1);
    const name = html.slice(index, nameEnd).toLowerCase();
    index = searchFrom(NOT_SPACE, html, nameEnd);
    let value = '';
    let end = nameEnd;
    if (html.charAt(index) === '=') {
      index = searchFrom(NOT_SPACE, html, index + 1);
      const quote = html.charAt(index);
      if (quote === '"' || quote === '\'') {
        const close = html.indexOf(quote, index + 1);
        if (close === -1) {
          return -1;
        }

        value = html.slice(index + 1, close);
        index = close + 1;
      } else {
        const valueEnd = searchFrom(UNQUOTED_VALUE_END, html, index);
        value = html.slice(index, valueEnd);
        index = valueEnd;
      }

      end = index;
    }

    // The parser keeps the first attribute of a name
    if (!attributes.has(name)) {
      attributes.set(name, { value, start, end });
    }
  }
}

/**
 * The index of the first match of a global regular expression from an index.
 *
 * @param pattern - The regular expression, global.
 * @param html - The text.
 * @param index - The index to search from.
 * @returns The index of the match, the length of the text without one.
 */
function searchFrom(pattern: RegExp, html: string, index: number): number {
  pattern.lastIndex = index;
  return pattern.exec(html)?.index ?? html.length;
}
