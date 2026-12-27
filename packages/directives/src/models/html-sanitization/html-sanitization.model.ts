import type { HtmlAttribute } from '../../types/html-attribute.type';
import type { HtmlSanitizeReport } from '../../types/html-sanitize-report.type';
import type { HtmlSanitizeResult } from '../../types/html-sanitize-result.type';
import type { HtmlSanitizerPolicy } from '../../types/html-sanitizer-policy.type';
import type { ImpliedEnd } from '../../types/implied-end.type';
import { isAllowedAttribute, isAllowedName } from '../../utils/html-name-policy/html-name-policy.utils';
import { decodeCharacterReferences, isSafeAnimationTarget, isSafeUrlAttribute, isTrustedResource } from '../../utils/url-sanitizer/url-sanitizer.utils';
import { HtmlTokenizer } from '../html-tokenizer/html-tokenizer.model';

/**
 * The elements the HTML parser stops at when it looks for the `p` to close (its "button scope").
 */
const BUTTON_SCOPE: ReadonlySet<string> = new Set(['applet', 'button', 'caption', 'html', 'marquee', 'object', 'table', 'td', 'template', 'th']);

/**
 * The elements the HTML parser stops at when it looks for the `a` to close: a table is none of them.
 */
const LINK_SCOPE: ReadonlySet<string> = new Set(['applet', 'caption', 'marquee', 'object', 'td', 'template', 'th']);

/**
 * The elements of a table holding what is no part of it.
 */
const CELLS: ReadonlySet<string> = new Set(['caption', 'td', 'th']);

/**
 * The elements the HTML parser stops at when it looks for the `li`, the `dd` or the `dt` to close: the "special" ones
 * but `address`, `div` and `p`.
 */
const LIST_ITEM_SCOPE: ReadonlySet<string> = new Set([
  'applet', 'area', 'article', 'aside', 'base', 'basefont', 'bgsound', 'blockquote', 'body', 'br', 'button', 'caption',
  'center', 'col', 'colgroup', 'dd', 'details', 'dir', 'dl', 'dt', 'embed', 'fieldset', 'figcaption', 'figure', 'footer',
  'form', 'frame', 'frameset', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'head', 'header', 'hgroup', 'hr', 'html', 'iframe',
  'img', 'input', 'keygen', 'li', 'link', 'listing', 'main', 'marquee', 'menu', 'meta', 'nav', 'noembed', 'noframes',
  'noscript', 'object', 'ol', 'param', 'plaintext', 'pre', 'script', 'search', 'section', 'select', 'source', 'style',
  'summary', 'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th', 'thead', 'title', 'tr', 'track', 'ul', 'wbr',
  'xmp'
]);

/**
 * The headings, each closing the heading it is in.
 */
const HEADINGS: ImpliedEnd = { closes: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']), scope: null };

/**
 * The `p` the elements of `CLOSING_P` close.
 */
const P_END: ImpliedEnd = { closes: new Set(['p']), scope: BUTTON_SCOPE };

/**
 * The elements whose start tag closes the `p` they are in.
 */
const CLOSING_P: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'center', 'dd', 'details', 'dialog', 'dir', 'div', 'dl', 'dt', 'fieldset',
  'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'li', 'listing',
  'main', 'menu', 'nav', 'ol', 'p', 'plaintext', 'pre', 'search', 'section', 'summary', 'table', 'ul', 'xmp'
]);

/**
 * The elements whose start tag closes other elements open, besides the `p`: the items of the lists, the
 * annotations of a `ruby`, the links, the headings and a table written in another one, outside its cells.
 */
const IMPLIED_ENDS: ReadonlyMap<string, ImpliedEnd> = new Map([
  ['a', { closes: new Set(['a']), scope: LINK_SCOPE }],
  ['dd', { closes: new Set(['dd', 'dt']), scope: LIST_ITEM_SCOPE }],
  ['dt', { closes: new Set(['dd', 'dt']), scope: LIST_ITEM_SCOPE }],
  ['h1', HEADINGS],
  ['h2', HEADINGS],
  ['h3', HEADINGS],
  ['h4', HEADINGS],
  ['h5', HEADINGS],
  ['h6', HEADINGS],
  ['li', { closes: new Set(['li']), scope: LIST_ITEM_SCOPE }],
  ['rp', { closes: new Set(['rp', 'rt']), scope: new Set(['ruby']) }],
  ['rt', { closes: new Set(['rp', 'rt']), scope: new Set(['ruby']) }],
  ['table', { closes: new Set(['table']), scope: new Set(['caption', 'td', 'template', 'th']) }]
]);

/**
 * The parts of a table, each with the elements holding it: its start tag closes what is open inside the nearest one, and
 * outside of a table the HTML parser drops it, or, on a page of the server, closes the cell the HTML is written in.
 */
const TABLE_PARTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['caption', new Set(['table'])],
  ['col', new Set(['colgroup', 'table'])],
  ['colgroup', new Set(['table'])],
  ['tbody', new Set(['table'])],
  ['td', new Set(['table', 'tbody', 'tfoot', 'thead', 'tr'])],
  ['tfoot', new Set(['table'])],
  ['th', new Set(['table', 'tbody', 'tfoot', 'thead', 'tr'])],
  ['thead', new Set(['table'])],
  ['tr', new Set(['table', 'tbody', 'tfoot', 'thead'])]
]);

/**
 * The elements holding only parts of a table: the HTML parser writes anything else before the table.
 */
const TABLE_HOSTS: ReadonlySet<string> = new Set(['colgroup', 'table', 'tbody', 'tfoot', 'thead', 'tr']);

/**
 * The elements of an SVG or of MathML holding other ones: the HTML parser reads no HTML there, and the tags of
 * `FOREIGN_ENDS` close them, up to the SVG.
 */
const FOREIGN_HOSTS: ReadonlySet<string> = new Set(['clipPath', 'defs', 'g', 'marker', 'mask', 'math', 'mrow', 'pattern', 'svg', 'switch', 'symbol', 'text', 'textPath', 'tspan']);

/**
 * The elements whose start tag closes the SVG or the MathML it is written in.
 */
const FOREIGN_ENDS: ReadonlySet<string> = new Set([
  'b', 'big', 'blockquote', 'body', 'br', 'center', 'code', 'dd', 'div', 'dl', 'dt', 'em', 'embed', 'font', 'h1', 'h2',
  'h3', 'h4', 'h5', 'h6', 'head', 'hr', 'i', 'img', 'li', 'listing', 'menu', 'meta', 'nobr', 'ol', 'p', 'pre', 'ruby', 's',
  'small', 'span', 'strike', 'strong', 'sub', 'sup', 'table', 'tt', 'u', 'ul', 'var'
]);

/**
 * The elements of an SVG whose content is HTML again (the one of a `title` is read as a text).
 */
const HTML_IN_SVG: ReadonlySet<string> = new Set(['desc', 'foreignobject']);

/**
 * The elements without content nor end tag.
 */
const VOID_ELEMENTS: ReadonlySet<string> = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'keygen', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/**
 * The elements removed with their content when they are not allowed: the scripts, the styles, the templates, and the
 * elements whose content stands in for what the browser does not show (`noscript`, the fallback of an `iframe` or of an
 * `object`), which would otherwise appear as text.
 */
const DROPPED_ELEMENTS: ReadonlySet<string> = new Set(['iframe', 'noembed', 'noframes', 'noscript', 'object', 'plaintext', 'script', 'style', 'template']);

/**
 * A `target` naming a window of its own, which gets `window.opener` unless `rel` says `noopener`: any but the names of
 * the page, and `_blank`, whose window gets none.
 */
const NAMED_WINDOW = /^(?!_(?:blank|parent|self|top)$)[^]/i;

/**
 * The most elements open one inside the other: an element opened deeper closes the innermost one first, so that the
 * searches of the elements open (the implied ends) take a bounded time per tag. A browser nests no deeper either
 * (Blink: 512).
 *
 * N.B. Deliberate: searching the elements open for each tag took a time quadratic in their number, and an HTML from a user
 * (`<div>` 80,000 times, 400 KB) blocked the event loop of the server for 30 s at each request of the page.
 */
const MAX_DEPTH = 512;

/**
 * A sanitization of an HTML: reads it token by token (see `HtmlTokenizer`) and writes again only the elements and the
 * attributes the policy keeps, the content of an element removed taking its place, but for the elements of
 * `DROPPED_ELEMENTS`, removed with their content. The comments, the doctypes and the processing instructions are always
 * removed.
 *
 * What it writes is well formed, so that the browser reads it as it is written, inside the element it fills, however the
 * input was written: the texts are encoded (`<` and `>`; the character references are kept, since they only ever decode
 * to text), the values of the attributes are between double quotes, encoded (`"`, `<` and `>`), each element is closed,
 * in order, and an end tag without its start tag is dropped (on the server, a `</div>` would close the element filled).
 * The elements the HTML parser closes on its own are closed where it would (an `li` before the next `li`, a `p` before a
 * `div`), and the ones with which it would close the element filled, or one holding it, are removed: on the server the
 * HTML is written in the page, where a `tr` ends the cell it is in, an `li` its item, a `div` its `p`. And a non-void
 * element closing itself (`<div />`) is written as an empty element. The texts of an element holding raw text kept
 * (`style`, if allowed) only encode `<`, which the parser of an SVG would read as a tag.
 *
 * Unlike the sanitizer of Angular, built on the parser of the browser, it needs no DOM: it gives the same HTML on the
 * server, where the page is rendered, and in the browser.
 */
export class HtmlSanitization {
  /**
   * What the sanitization keeps.
   */
  private readonly _policy: HtmlSanitizerPolicy;
  /**
   * The name of the element the HTML fills, its `localName`.
   */
  private readonly _host: string;
  /**
   * Whether that element holds only parts of a table (see `TABLE_HOSTS`).
   */
  private readonly _fillsTable: boolean;
  /**
   * Whether that element is one of an SVG or of MathML (see `FOREIGN_HOSTS`).
   */
  private readonly _fillsForeign: boolean;
  /**
   * The HTML written so far.
   */
  private _output = '';
  /**
   * The elements open, from the outermost.
   */
  private readonly _open = new Array<string>();
  /**
   * How many elements of each name are open, so that an end tag or a start tag closing an element not open searches
   * nothing.
   */
  private readonly _openCounts = new Map<string, number>();
  /**
   * The element removed with its content being skipped, `null` outside of one.
   */
  private _dropped: string | null = null;
  /**
   * How many elements named as `_dropped` are open inside the one being skipped, itself included.
   */
  private _droppedDepth = 0;
  /**
   * The names of the elements removed, `null` while none was.
   */
  private _removedElements: Set<string> | null = null;
  /**
   * The attributes removed, as `element[attribute]`, `null` while none was.
   */
  private _removedAttributes: Set<string> | null = null;

  /**
   * Creates the sanitization of an HTML.
   *
   * @param policy - What the sanitization keeps.
   * @param host - The name of the element the HTML fills, its `localName`.
   */
  constructor(policy: HtmlSanitizerPolicy, host: string) {
    this._policy = policy;
    this._host = host;
    this._fillsTable = TABLE_HOSTS.has(host);
    this._fillsForeign = FOREIGN_HOSTS.has(host);
  }

  /**
   * Sanitizes an HTML. To be called once.
   *
   * @param html - The HTML to sanitize.
   * @returns The HTML sanitized, and what was removed from it.
   */
  public run(html: string): HtmlSanitizeResult {
    const tokenizer = new HtmlTokenizer(html);
    while (tokenizer.next()) {
      if (this._dropped !== null) {
        this._skip(tokenizer);
        continue;
      }

      switch (tokenizer.kind) {
        case 'text':
          this._writeText(tokenizer.text.replace(/[<>]/g, character => character === '<' ? '&lt;' : '&gt;'));
          break;
        case 'raw-text':
          this._writeText(tokenizer.text.replace(/</g, '&lt;'));
          break;
        case 'start-tag':
          this._writeStartTag(tokenizer);
          break;
        case 'end-tag':
          this._writeEndTag(tokenizer.name);
          break;
      }
    }

    this._closeFrom(0);
    return { html: this._output, report: this._createReport() };
  }

  /**
   * Skips a token inside an element removed with its content, counting the elements of its name opened and closed in it.
   *
   * @param tokenizer - The tokenizer, on the token to skip.
   */
  private _skip(tokenizer: HtmlTokenizer): void {
    if (tokenizer.kind === 'start-tag' && tokenizer.name === this._dropped) {
      this._droppedDepth++;
    } else if (tokenizer.kind === 'end-tag' && tokenizer.name === this._dropped && --this._droppedDepth === 0) {
      this._dropped = null;
    }
  }

  /**
   * Writes a text, encoded: none between the parts of the table the HTML fills, where the page would show it before it.
   *
   * @param text - The text.
   */
  private _writeText(text: string): void {
    if (!this._fillsTable || this._isAnyOpen(CELLS)) {
      this._output = `${this._output}${text}`;
    }
  }

  /**
   * Writes a start tag with the attributes kept, once the elements it closes are closed, or removes it.
   *
   * @param tokenizer - The tokenizer, on the start tag.
   */
  private _writeStartTag(tokenizer: HtmlTokenizer): void {
    const { name } = tokenizer;
    if (!isAllowedName(this._policy.elements, name)) {
      (this._removedElements ??= new Set()).add(name);
      if (DROPPED_ELEMENTS.has(name)) {
        this._dropped = name;
        this._droppedDepth = 1;
      }

      return;
    }

    if (!this._closeBefore(name)) {
      (this._removedElements ??= new Set()).add(name);
      return;
    }

    const opens = !VOID_ELEMENTS.has(name) && !tokenizer.selfClosing;
    if (opens && this._open.length === MAX_DEPTH) {
      this._closeFrom(MAX_DEPTH - 1);
    }

    this._output = `${this._output}<${name}${this._writeAttributes(name, tokenizer.attributes)}>`;
    if (!opens) {
      // A non-void element closing itself is written empty
      if (!VOID_ELEMENTS.has(name)) {
        this._output = `${this._output}</${name}>`;
      }

      return;
    }

    this._open.push(name);
    this._openCounts.set(name, (this._openCounts.get(name) ?? 0) + 1);
  }

  /**
   * Writes the attributes kept of a start tag: allowed, holding only URLs allowed, and never making an SVG animation
   * write an `href` (see `isSafeAnimationTarget`).
   *
   * What a `target` opens gets no `window.opener`, with which its page would send the tab of the application elsewhere:
   * `rel`, read as the browser does, its character references decoded, loses `opener`, and gets `noopener` where the
   * target is the name of a window, which `_blank` implies.
   *
   * @param element - The name of the element.
   * @param attributes - The attributes of the tag, `null` without attributes.
   * @returns The attributes, each after a space.
   */
  private _writeAttributes(element: string, attributes: readonly HtmlAttribute[] | null): string {
    let written = '';
    if (attributes === null) {
      return written;
    }

    let opened = attributes.some(({ name, value }) => name === 'target' && NAMED_WINDOW.test(value) && isAllowedAttribute(this._policy.attributes, element, name));
    for (let i = 0; i < attributes.length; i++) {
      const { name } = attributes[i];
      let { value } = attributes[i];
      if (name === 'rel') {
        const tokens = decodeCharacterReferences(value).split(/\s+/).filter(token => token.toLowerCase() !== 'opener');
        if (opened && !tokens.some(token => token.toLowerCase() === 'noopener')) {
          tokens.push('noopener');
        }

        // Decoded once: a reference it spelled stays a text
        value = tokens.join(' ').trim().replaceAll('&', '&amp;');
      }

      if (isAllowedAttribute(this._policy.attributes, element, name) && isSafeUrlAttribute(element, name, value, this._policy.urlSchemes) && isTrustedResource(element, name, value, this._policy.trustedOrigins) && isSafeAnimationTarget(element, name, value)) {
        opened &&= name !== 'rel';
        written = `${written} ${name}="${value.replace(/["<>]/g, encodeAttributeCharacter)}"`;
      } else {
        (this._removedAttributes ??= new Set()).add(`${element}[${name}]`);
      }
    }

    return opened ? `${written} rel="noopener"` : written;
  }

  /**
   * Closes the nearest element of a name open, with the elements open inside it: an end tag without its start tag is
   * dropped.
   *
   * @param name - The name of the end tag.
   */
  private _writeEndTag(name: string): void {
    if (this._openCounts.get(name)) {
      this._closeFrom(this._open.lastIndexOf(name));
    }
  }

  /**
   * Closes the elements a start tag closes, as the HTML parser does.
   *
   * @param name - The name of the start tag.
   * @returns `false` when it would close the element filled, or one holding it: the tag cannot be written.
   */
  private _closeBefore(name: string): boolean {
    const parents = TABLE_PARTS.get(name);
    if (parents) {
      return this._closeToParent(parents);
    }

    if ((this._fillsTable && !this._isAnyOpen(CELLS)) || (this._fillsForeign && FOREIGN_ENDS.has(name) && !this._isAnyOpen(HTML_IN_SVG))) {
      return false;
    }

    const impliedEnd = IMPLIED_ENDS.get(name);
    return (!CLOSING_P.has(name) || this._closeImplied(P_END)) && (!impliedEnd || this._closeImplied(impliedEnd));
  }

  /**
   * Closes what is open inside the nearest element holding a part of a table.
   *
   * @param parents - The names of the elements holding it.
   * @returns `false` when neither an element open nor the one filled holds it.
   */
  private _closeToParent(parents: ReadonlySet<string>): boolean {
    for (let i = this._open.length - 1; i >= 0; i--) {
      if (parents.has(this._open[i]) || this._open[i] === 'template') {
        this._closeFrom(i + 1);
        return true;
      }
    }

    if (!parents.has(this._host)) {
      return false;
    }

    this._closeFrom(0);
    return true;
  }

  /**
   * Closes the element a start tag closes, if open, as the HTML parser does.
   *
   * @param impliedEnd - The elements the start tag closes, and the ones the search stops at.
   * @returns `false` when the one to close is the element filled, or could be one holding it: only the search for an
   *   item of a list goes on past an element filled which is no scope, since a `p` or a link there cannot be known.
   */
  private _closeImplied({ closes, scope }: ImpliedEnd): boolean {
    if (!this._isAnyOpen(closes)) {
      const reachesHost = scope === null ? this._open.length === 0 : !this._isAnyOpen(scope);
      return !reachesHost || !(closes.has(this._host) || (scope === LIST_ITEM_SCOPE && !scope.has(this._host)));
    }

    let i = this._open.length - 1;
    while (scope !== null && !closes.has(this._open[i]) && !scope.has(this._open[i])) {
      i--;
    }

    if (closes.has(this._open[i])) {
      this._closeFrom(i);
    }

    return true;
  }

  /**
   * Closes the elements open from an index of `_open`, the innermost first.
   *
   * @param index - The index of the outermost element to close.
   */
  private _closeFrom(index: number): void {
    while (this._open.length > index) {
      const name = this._open.pop()!;
      this._openCounts.set(name, this._openCounts.get(name)! - 1);
      this._output = `${this._output}</${name}>`;
    }
  }

  /**
   * Tells whether an element of one of some names is open.
   *
   * @param names - The names.
   * @returns `true` when one is.
   */
  private _isAnyOpen(names: ReadonlySet<string>): boolean {
    for (const name of names) {
      if (this._openCounts.get(name)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Creates the report of what was removed.
   *
   * @returns The report, `undefined` when nothing was removed.
   */
  private _createReport(): HtmlSanitizeReport | undefined {
    if (this._removedElements === null && this._removedAttributes === null) {
      return undefined;
    }

    return {
      removedElements: this._removedElements === null ? [] : Array.from(this._removedElements),
      removedAttributes: this._removedAttributes === null ? [] : Array.from(this._removedAttributes)
    };
  }
}

/**
 * Encodes a character of the value of an attribute written between double quotes.
 *
 * @param character - `"`, `<` or `>`.
 * @returns Its character reference.
 */
function encodeAttributeCharacter(character: string): string {
  switch (character) {
    case '"':
      return '&quot;';
    case '<':
      return '&lt;';
    default:
      return '&gt;';
  }
}
