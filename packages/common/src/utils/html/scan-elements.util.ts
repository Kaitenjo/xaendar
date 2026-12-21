/**
 * The elements whose text the HTML parser reads as text up to their end tag, never as markup: a `<script>` written in a
 * `<textarea>` is not an element.
 */
const RAW_TEXT_ELEMENTS = new Map(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes'].map(name => [name, new RegExp(`</${name}[\\s/>]`, 'gi')]));

/**
 * The end tag of a `<noscript>`, whose text a browser running scripts reads as text.
 */
const NOSCRIPT_END = /<\/noscript[\s/>]/gi;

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
   * Its text, for an element whose text is never markup (`<script>`, `<style>`, `<textarea>`, `<title>`…).
   */
  readonly text?: string;
};

/**
 * Reads the elements of a page as the HTML parser does, in order, as far as the start tags go, its doctype included
 * (named `!doctype`): comments and end tags are passed over, an attribute value may hold any character (a `>`, another
 * attribute written as text), a tag is named by its whole name (`<style-guide>` is no `<style>`), and the text of a
 * raw-text element (a `<script>`, a `<style>`, a `<textarea>`…) runs up to its end tag, or to the end of the page
 * without one, as the one of a `<noscript>` with `scripting`; a tag the page ends in is dropped. A regular expression matching the elements would take what a comment
 * or an attribute value holds for an element, and a custom element whose name starts with `style-` or `script-` for an
 * inline one.
 *
 * @param html - The page.
 * @param options - Whether the page is read as a browser running scripts parses it.
 * @returns Its elements, with their attributes and their indexes in the page.
 */
export function scanElements(html: string, options?: ScanOptions): ScannedElement[] {
  const elements = new Array<ScannedElement>();
  let index = 0;
  while ((index = html.indexOf('<', index)) !== -1) {
    const start = index;
    if (html.startsWith('<!--', index)) {
      const close = html.indexOf('-->', index + 4);
      index = close === -1 ? html.length : close + 3;
      continue;
    }

    const next = html.charAt(index + 1);
    // An end tag, a doctype or a processing instruction is passed over up to its >, the doctype kept
    if (next === '/' || next === '!' || next === '?') {
      const close = html.indexOf('>', index + 2);
      if (close !== -1 && html.slice(index + 1, index + 1 + DOCTYPE.length).toLowerCase() === DOCTYPE) {
        elements.push({ name: DOCTYPE, attributes: NO_ATTRIBUTES, start, end: close + 1 });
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

    const endTag = name === 'noscript' && options?.scripting ? NOSCRIPT_END : RAW_TEXT_ELEMENTS.get(name);
    if (!endTag) {
      elements.push({ name, attributes, start, end: index });
      continue;
    }

    // The end tag: `</` and the name, in any case, followed by whitespace, `/` or `>`; the end of the page without one
    const textEnd = searchFrom(endTag, html, index);
    elements.push({ name, attributes, start, end: index, text: html.slice(index, textEnd) });
    index = textEnd;
  }

  return elements;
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
